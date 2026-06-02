import { Client } from '@gradio/client';
import fs from 'fs';
import ClassificationResultRepositories from '../repositories/classification-result-repositories.js';
import SessionRepositories from '../../sessions/repositories/session-repositories.js';
import response from '../../../utils/response.js';
import InvariantError from '../../../exceptions/invariant-error.js';
import NotFoundError from '../../../exceptions/not-found-error.js';
import AuthorizationError from '../../../exceptions/authorization-error.js';
import { diagnosisMap, riskMap } from '../../../utils/classification.js';

export const makePrediction = async (req, res, next) => {
  const { sessionId } = req.params;
  const { id: userId } = req.user;

  const validSession = await SessionRepositories.verifySessionId(sessionId);
  if (!validSession) return next(new NotFoundError('Session not found'));

  const validSessionOwner = await SessionRepositories.verifySessionOwner(userId, sessionId);
  if (!validSessionOwner) return next(new AuthorizationError('You don\'t have access to the following resource'));

  const image = await SessionRepositories.getSessionImage(sessionId);

  const fileBuffer = await fs.promises.readFile(image.path);
  const blob = new Blob([fileBuffer], { type: image.mimetype });

  const client = await Client.connect('Henoch10/teraliteskin');
  const modelResponse = await client.predict('/predict_skin', {
    img: blob,
  });

  const label = modelResponse.data[0].label;
  const diagnosis = diagnosisMap[label];
  const confidence = modelResponse.data[0].confidences.find((item) => item.label === label).confidence;
  const riskLevel = riskMap[label];
  const predictedClass = diagnosis;
  const probabilities = modelResponse.data[0].confidences.map((item) => ({
    ...item,
    label: diagnosisMap[item.label]
  }));

  console.log(probabilities);

  const modelResponseJson = {
    diagnosis,
    confidence,
    riskLevel,
    predictedClass,
    probabilities
  };

  console.log(modelResponseJson);

  try {
    const id = await ClassificationResultRepositories.createClassificationResult(sessionId, modelResponseJson);
    return response(res, 201, 'Classification result created successfully', id);
  } catch (error) {
    console.error('error: ', error.message);
    return next(new InvariantError('Error while trying to create prediction'));
  }
};

export const viewPrediction = async (req, res, next) => {
  const { sessionId } = req.params;
  const { id: userId } = req.user;

  const validSession = await SessionRepositories.verifySessionId(sessionId);
  if (!validSession) return next(new NotFoundError('Session not found'));

  const validSessionOwner = await SessionRepositories.verifySessionOwner(userId, sessionId);
  if (!validSessionOwner) return next(new AuthorizationError('You don\'t have access to the following resource'));

  try {
    const classification = await ClassificationResultRepositories.getClassificationResult(sessionId);
    return response(res, 200, 'Classification result found', classification);
  } catch (error) {
    console.error('error: ', error.message);
    return next(new InvariantError('Error while trying to find prediction'));
  }
};

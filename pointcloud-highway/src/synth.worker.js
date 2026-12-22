import { synthesize } from './synth.js';
import { decodeSurvey, decodeRoadStrips } from './survey.js';
import { bakeRoads } from './roadtex.js';

self.onmessage = async (ev) => {
  const { data, options, surveyBuffer, roadBuffer } = ev.data;
  const t0 = performance.now();
  try {
    const survey = surveyBuffer ? await decodeSurvey(surveyBuffer, (p) => self.postMessage({ type: 'progress', p: p * 0.3 })) : null;
    const out = synthesize(data, { ...options, survey }, (p) => self.postMessage({ type: 'progress', p: survey ? 0.3 + p * 0.7 : p }));
    self.postMessage({ type: 'done', ms: performance.now() - t0, roads: bakeRoads(out, data, roadBuffer ? await decodeRoadStrips(roadBuffer) : null), ...out }, ['pos', 'inten', 'cls', 'dev', 'elem', 'nrm', 'rgb', 'sp'].filter((k) => out[k]).map((k) => out[k].buffer));
  } catch (err) { self.postMessage({ type: 'error', message: String((err && err.message) || err) }); }
};

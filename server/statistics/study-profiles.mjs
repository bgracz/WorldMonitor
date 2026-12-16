import {correctedCalibrationVersion,confirmCalibrated,calibrationTrace} from './calibrated-discovery.mjs';

export const studyProfiles=Object.freeze({
  'SHORT-TERM':Object.freeze({training:96,gap:8,validation:60,trainingDelay:2,publicationGrace:7}),
  STANDARD:Object.freeze({training:144,gap:8,validation:100,trainingDelay:2,publicationGrace:7}),
  'LONG-TERM':Object.freeze({training:190,gap:8,validation:222,trainingDelay:2,publicationGrace:7})
});

// Preserve the method used by frozen studies even when another version becomes the default.
export const studyMethods=Object.freeze({
  [correctedCalibrationVersion]:Object.freeze({confirm:confirmCalibrated,trace:calibrationTrace})
});

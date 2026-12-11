/** Run with: node --import tsx scripts/validate_research.ts */
import { runAnalyticMeasurementValidation } from '../src/core/researchValidation';
const report = runAnalyticMeasurementValidation();
console.log(JSON.stringify({ ...report, generatedAt: new Date().toISOString(), runtime: process.version, platform: process.platform }, null, 2));
if (!report.passed) process.exitCode = 1;

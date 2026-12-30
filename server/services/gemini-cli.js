/**
 * Backward-compatibility alias forwarding to official Antigravity CLI (`agy`) runner.
 */
const antigravityCli = require('./antigravity-cli');

module.exports = {
  getGeminiCliStatus: antigravityCli.getAntigravityCliStatus,
  runGeminiCliText: antigravityCli.runAntigravityCliText,
  ...antigravityCli,
};

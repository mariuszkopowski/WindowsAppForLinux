const { edgeWindowsUserAgent } = require('./userAgent');

const CLOUD_ENVIRONMENTS = {
  commercial: 'https://windows.cloud.microsoft/#/devices',
  gcchigh: 'https://rdweb.wvd.azure.us/arm/webclient/index.html',
  dod: 'https://rdweb.wvd.microsoft.us/arm/webclient/index.html',
};

module.exports = {
  url: CLOUD_ENVIRONMENTS.commercial,
  cloudEnvironments: CLOUD_ENVIRONMENTS,
  // Spoof as Edge on Windows — required for full AVD feature compatibility
  // Version follows the bundled Chromium (see userAgent.js)
  userAgent: edgeWindowsUserAgent(),
  // Persistent partition — session survives restarts; clear via "Quit and clear session" in tray
  sessionPartition: 'persist:windows-app',
  window: {
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 600,
  },
};

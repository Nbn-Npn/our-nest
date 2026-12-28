const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

if (config.transformer) {
  config.transformer.getTransformOptions = async () => ({
    transform: {
      experimentalImportSupport: false,
      inlineRequires: true,
    },
  });
  config.transformer.minifierConfig = {
    ...(config.transformer.minifierConfig || {}),
    compress: {
      ...((config.transformer.minifierConfig && config.transformer.minifierConfig.compress) || {}),
      drop_console: true,
    },
  };
}

module.exports = config;

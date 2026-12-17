'use strict';

const {
  AndroidConfig,
  withInfoPlist,
  createRunOncePlugin,
} = require('expo/config-plugins');

const PLUGIN_NAME = '@config-plugins/react-native-webrtc';
const PLUGIN_VERSION = '15.0.0-pladichat.1';

/**
 * Local copy of the small Expo config-plugin behavior needed by WebRTC.
 * This avoids the upstream package's Expo SDK 56-only peer dependency,
 * which blocks npm install in this SDK 58 project. It does NOT claim that
 * react-native-webrtc has been natively compiled/tested against SDK 58.
 */
const withWebRTC = (config, options = {}) => {
  const cameraPermission = options.cameraPermission ||
    'Allow $(PRODUCT_NAME) to access your camera';
  const microphonePermission = options.microphonePermission ||
    'Allow $(PRODUCT_NAME) to access your microphone';

  config = withInfoPlist(config, (mod) => {
    mod.modResults.NSCameraUsageDescription = cameraPermission;
    mod.modResults.NSMicrophoneUsageDescription = microphonePermission;
    return mod;
  });

  config.ios = config.ios || {};
  config.ios.bitcode = false;

  config = AndroidConfig.Permissions.withPermissions(config, [
    'android.permission.ACCESS_NETWORK_STATE',
    'android.permission.CAMERA',
    'android.permission.INTERNET',
    'android.permission.MODIFY_AUDIO_SETTINGS',
    'android.permission.RECORD_AUDIO',
    'android.permission.SYSTEM_ALERT_WINDOW',
    'android.permission.WAKE_LOCK',
    'android.permission.BLUETOOTH',
  ]);

  return config;
};

module.exports = createRunOncePlugin(withWebRTC, PLUGIN_NAME, PLUGIN_VERSION);

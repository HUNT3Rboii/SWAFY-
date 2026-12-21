// Metro (the bundler) settings for the SWAFY monorepo.
// The app imports @swafy/api-client, @swafy/map-core and @swafy/map-mobile from
// packages/, which is outside apps/mobile, so Metro must watch those folders and
// find their dependencies (openapi-fetch, MapLibre...) in apps/mobile/node_modules.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [
  ...(config.watchFolders ?? []),
  ...['api-client', 'map-core', 'map-mobile'].map((name) => path.resolve(monorepoRoot, 'packages', name)),
];
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, 'node_modules')];

module.exports = config;

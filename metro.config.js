const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config')

/**
 * Metro configuration
 * https://facebook.github.io/metro/docs/configuration
 *
 * @type {import('metro-config').MetroConfig}
 */
const config = {
  resolver: {
    // 车机/精简构建环境 inotify 上限低（8192），把原生工程目录排除出 Metro 的递归监听
    blockList: /(\/__tests__\/.*)$|(\/node_modules\/[^/]+\/(android|ios|windows)\/)|(\/android\/build\/)|(\/\.git\/)/,
    extraNodeModules: {
      // crypto: require.resolve('react-native-quick-crypto'),
      // stream: require.resolve('stream-browserify'),
      buffer: require.resolve('@craftzdog/react-native-buffer'),
    },
  },
}

module.exports = mergeConfig(getDefaultConfig(__dirname), config)

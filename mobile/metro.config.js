// Lets the app reuse the web app's logic in ../src (room schema, merging,
// shopping list, categories, recipes) instead of copying it.
const path = require('path')
const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)
const shared = path.resolve(__dirname, '../src')

config.watchFolders = [...(config.watchFolders ?? []), shared]

// A package imported from ../src (zod) would otherwise be looked up in the web
// app's node_modules, which Metro doesn't watch. Resolve it from here instead.
const upstream = config.resolver.resolveRequest
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const isPackage = !moduleName.startsWith('.') && !path.isAbsolute(moduleName)
  const fromShared = context.originModulePath.startsWith(shared + path.sep)
  const ctx = isPackage && fromShared ? { ...context, originModulePath: path.join(__dirname, 'package.json') } : context
  return upstream ? upstream(ctx, moduleName, platform) : ctx.resolveRequest(ctx, moduleName, platform)
}

module.exports = config

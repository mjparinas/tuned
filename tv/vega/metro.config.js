const path = require("path");
const { getDefaultConfig, mergeConfig } = require("@react-native/metro-config");

// @tuned/shared (tv/shared) is a file: dependency, linked from node_modules to a folder outside this project, so Metro
// watches it too, and what its compiled code needs (Babel's helpers) is looked up in this project's node_modules.
const moduleRoot = path.resolve(__dirname, "turbo-module");
const escape = (p) => p.replace(/[/\\^$.*+?()[\]{}|-]/g, "\\$&");
const below = (dir) => new RegExp(`^${escape(path.join(moduleRoot, dir))}[/\\\\].*`);

const defaultConfig = getDefaultConfig(__dirname);

module.exports = mergeConfig(defaultConfig, {
    watchFolders: [path.resolve(__dirname, "../shared"), moduleRoot],
    resolver: {
        unstable_enableSymlinks: true,
        unstable_enablePackageExports: true,
        nodeModulesPaths: [path.resolve(__dirname, "node_modules")],
        blockList: [
            defaultConfig.resolver.blockList,
            // Turbo Module native build output (symlinks break Metro's file map).
            below("build"),
            below("node_modules"),
        ],
    },
});

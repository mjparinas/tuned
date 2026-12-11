// swift-tools-version: 6.0
import PackageDescription

// Tuned's rules for iPhone, iPad and Apple TV, with no screen code: the Swift port of :core (docs/decisions/apple.md).
// Pure Swift (no Foundation APIs that only exist through the Apple bridge), so `swift test` runs on Linux in CI.
// This Mac has only the Command Line Tools (no Xcode), which cannot link PackageDescription locally.
let package = Package(
    name: "TunedCore",
    platforms: [
        .macOS(.v13),
        .iOS(.v16),
        .tvOS(.v16),
    ],
    products: [
        .library(name: "TunedCore", targets: ["TunedCore"]),
    ],
    targets: [
        .target(name: "TunedCore"),
        .testTarget(name: "TunedCoreTests", dependencies: ["TunedCore"]),
    ]
)

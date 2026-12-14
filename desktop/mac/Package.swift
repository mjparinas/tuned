// swift-tools-version:5.9
// Tuned Helper for Mac (docs/decisions/web.md#built-tuned-helper-for-mac-melvin-2026-12-06): relays the one stream
// /watch plays, from the person's provider to their own browser, on 127.0.0.1 only.
import PackageDescription

let package = Package(
    name: "TunedHelper",
    platforms: [.macOS(.v13)],
    products: [
        .executable(name: "TunedHelper", targets: ["TunedHelper"]),
    ],
    dependencies: [
        .package(path: "../../apple/TunedCore"),
        .package(url: "https://github.com/apple/swift-certificates.git", from: "1.0.0"),
        .package(url: "https://github.com/apple/swift-asn1.git", from: "1.0.0"),
        .package(url: "https://github.com/apple/swift-crypto.git", "3.0.0" ..< "5.0.0"),
    ],
    targets: [
        .target(
            name: "HelperCore",
            dependencies: [
                .product(name: "TunedCore", package: "TunedCore"),
                .product(name: "X509", package: "swift-certificates"),
                .product(name: "SwiftASN1", package: "swift-asn1"),
                .product(name: "Crypto", package: "swift-crypto"),
            ]
        ),
        .executableTarget(name: "TunedHelper", dependencies: ["HelperCore"]),
        .testTarget(name: "HelperCoreTests", dependencies: ["HelperCore"]),
    ]
)

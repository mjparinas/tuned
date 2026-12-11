/// A stream's id, stable across refreshes so favourites and resume points survive. Xtream URLs end in the stream id
/// (`/live/user/pass/1234.ts`); that, the section and the name identify a stream even if the login changes. The Swift
/// port of `core/StableId.kt` — the FNV-1a values must match Android bit for bit.
public enum StableId {
    public static func of(_ entry: PlaylistEntry) -> Int64 {
        let address = StreamLink.address(entry.url)
        let withoutQuery = Text.beforeFirst(address, "?")
        let file = Text.afterLast(withoutQuery, "/")
        let tail = file.contains(".") ? String(file[..<(file.lastIndex(of: ".") ?? file.endIndex)]) : file
        return fnv64("\(entry.kind.rawValue)|\(tail)|\(entry.name)")
    }

    /// A whole show's id, for a favourite that is the show itself rather than one episode. `showKey` is
    /// ``Episodes/showKey(_:)``.
    public static func show(_ showKey: String) -> Int64 { fnv64("show|\(showKey)") }

    public static func fnv64(_ text: String) -> Int64 {
        var hash: UInt64 = 0xCBF2_9CE4_8422_2325 // FNV-1a offset basis
        for byte in text.utf8 {
            hash ^= UInt64(byte)
            hash &*= 0x100_0000_01B3
        }
        return Int64(bitPattern: hash)
    }
}

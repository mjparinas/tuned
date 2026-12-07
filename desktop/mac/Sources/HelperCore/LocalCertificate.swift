import Crypto
import Foundation
import Security
import SwiftASN1
import X509

/// The certificate Safari needs to reach the helper over https (Melvin, 2026-12-06: "Local cert"). Made on this Mac
/// at first run, for 127.0.0.1 and localhost only. It is a leaf (not a certificate authority, so it can't vouch for
/// any other site), trusted in the login keychain for TLS only, and its key never leaves the keychain.
public enum LocalCertificate {
    static let label = "Tuned Helper (127.0.0.1)"
    static let tag = Data("com.tunedplayer.helper.tls".utf8)
    static let lifetime: TimeInterval = 800 * 86400 // under Apple's 825-day limit for TLS server certificates
    static let renewBefore: TimeInterval = 30 * 86400
    static let expiryKey = "certificateExpires"

    /// The DER bytes of a new self-signed certificate for this Mac, and its private key.
    public static func make(now: Date = Date()) throws -> (der: [UInt8], key: P256.Signing.PrivateKey) {
        let key = P256.Signing.PrivateKey()
        let name = try DistinguishedName {
            CommonName("Tuned Helper on this Mac")
            OrganizationName("Tuned")
        }
        let extensions = try Certificate.Extensions {
            Critical(BasicConstraints.notCertificateAuthority)
            Critical(KeyUsage(digitalSignature: true))
            try ExtendedKeyUsage([.serverAuth])
            SubjectAlternativeNames([
                .dnsName("localhost"),
                .ipAddress(ASN1OctetString(contentBytes: [127, 0, 0, 1])),
            ])
        }
        let certificate = try Certificate(
            version: .v3,
            serialNumber: Certificate.SerialNumber(),
            publicKey: .init(key.publicKey),
            notValidBefore: now.addingTimeInterval(-3600),
            notValidAfter: now.addingTimeInterval(lifetime),
            issuer: name,
            subject: name,
            signatureAlgorithm: .ecdsaWithSHA256,
            extensions: extensions,
            issuerPrivateKey: .init(key)
        )
        var serializer = DER.Serializer()
        try serializer.serialize(certificate)
        return (serializer.serializedBytes, key)
    }

    /// The identity the https listener uses: the one in the keychain, or a new one when there is none or it's
    /// about to expire. Nil when the keychain refused.
    public static func identity(defaults: UserDefaults = .standard) -> SecIdentity? {
        let expires = defaults.object(forKey: expiryKey) as? Date ?? .distantPast
        if expires.timeIntervalSinceNow > renewBefore, let found = find() { return found }
        remove()
        guard let made = try? make(),
              let certificate = SecCertificateCreateWithData(nil, Data(made.der) as CFData),
              let secKey = SecKeyCreateWithData(made.key.x963Representation as CFData, [
                  kSecAttrKeyType: kSecAttrKeyTypeECSECPrimeRandom,
                  kSecAttrKeyClass: kSecAttrKeyClassPrivate,
                  kSecAttrKeySizeInBits: 256,
              ] as CFDictionary, nil)
        else { return nil }
        let addKey = SecItemAdd([
            kSecClass: kSecClassKey,
            kSecValueRef: secKey,
            kSecAttrLabel: label,
            kSecAttrApplicationTag: tag,
            kSecAttrIsPermanent: true,
        ] as CFDictionary, nil)
        let addCert = SecItemAdd([
            kSecClass: kSecClassCertificate,
            kSecValueRef: certificate,
            kSecAttrLabel: label,
        ] as CFDictionary, nil)
        guard addKey == errSecSuccess || addKey == errSecDuplicateItem,
              addCert == errSecSuccess || addCert == errSecDuplicateItem
        else {
            HelperLog.shared.add("keychain refused the certificate (\(addKey), \(addCert))")
            return nil
        }
        defaults.set(Date().addingTimeInterval(lifetime), forKey: expiryKey)
        defaults.set(false, forKey: trustedKey)
        var identity: SecIdentity?
        SecIdentityCreateWithCertificate(nil, certificate, &identity)
        return identity
    }

    static func find() -> SecIdentity? {
        var result: CFTypeRef?
        let status = SecItemCopyMatching([
            kSecClass: kSecClassIdentity,
            kSecAttrLabel: label,
            kSecReturnRef: true,
        ] as CFDictionary, &result)
        guard status == errSecSuccess, let result, CFGetTypeID(result) == SecIdentityGetTypeID() else { return nil }
        return (result as! SecIdentity)
    }

    static func remove() {
        SecItemDelete([kSecClass: kSecClassCertificate, kSecAttrLabel: label] as CFDictionary)
        SecItemDelete([kSecClass: kSecClassKey, kSecAttrApplicationTag: tag] as CFDictionary)
    }

    static let trustedKey = "certificateTrusted"

    /// Whether this person already trusted the current certificate.
    public static func isTrusted(_ identity: SecIdentity, defaults: UserDefaults = .standard) -> Bool {
        guard defaults.bool(forKey: trustedKey) else { return false }
        var certificate: SecCertificate?
        guard SecIdentityCopyCertificate(identity, &certificate) == errSecSuccess, let certificate else { return false }
        var settings: CFArray?
        return SecTrustSettingsCopyTrustSettings(certificate, .user, &settings) == errSecSuccess
    }

    /// Trusts the certificate for TLS in this person's login keychain. macOS asks for their password; this blocks
    /// until they answer, so call it off the main thread.
    public static func trust(_ identity: SecIdentity, defaults: UserDefaults = .standard) -> Bool {
        var certificate: SecCertificate?
        guard SecIdentityCopyCertificate(identity, &certificate) == errSecSuccess, let certificate else { return false }
        let policy = SecPolicyCreateSSL(true, "127.0.0.1" as CFString)
        let settings = [[
            kSecTrustSettingsPolicy: policy,
            kSecTrustSettingsResult: NSNumber(value: SecTrustSettingsResult.trustRoot.rawValue),
        ]] as CFArray
        let status = SecTrustSettingsSetTrustSettings(certificate, .user, settings)
        HelperLog.shared.add(status == errSecSuccess ? "certificate trusted" : "certificate not trusted (\(status))")
        defaults.set(status == errSecSuccess, forKey: trustedKey)
        return status == errSecSuccess
    }
}

package dev.phosphoros.phone;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPrivateKeySpec;
import java.security.spec.ECPublicKeySpec;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * The phone's half of Web Push encryption (RFC 8291, aes128gcm of RFC 8188). The PC's half is encrypt() in
 * server/push.ts. The private key never leaves the phone, so Google carries the alert but cannot read it.
 * No Android classes here: tests/phoneapp.ts runs it on the PC.
 */
final class WebPush {
    private WebPush() {}

    /** { private scalar (32), public point (65), auth secret (16) } */
    static byte[][] newKeys() throws GeneralSecurityException {
        KeyPairGenerator g = KeyPairGenerator.getInstance("EC");
        g.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair p = g.generateKeyPair();
        byte[] auth = new byte[16];
        new SecureRandom().nextBytes(auth);
        ECPoint w = ((ECPublicKey) p.getPublic()).getW();
        byte[] pub = join(new byte[] {4}, fixed(w.getAffineX()), fixed(w.getAffineY()));
        return new byte[][] {fixed(((ECPrivateKey) p.getPrivate()).getS()), pub, auth};
    }

    static byte[] decrypt(byte[] msg, byte[] priv, byte[] pub, byte[] auth) throws GeneralSecurityException {
        // Header: salt (16) | record size (4) | key length (1) | the sender's public key (65)
        if (msg.length < 21 + 65 + 17 || msg[20] != 65 || msg[21] != 4) throw new GeneralSecurityException("not an aes128gcm push message");
        byte[] salt = Arrays.copyOfRange(msg, 0, 16);
        byte[] from = Arrays.copyOfRange(msg, 21, 86);

        AlgorithmParameters ap = AlgorithmParameters.getInstance("EC");
        ap.init(new ECGenParameterSpec("secp256r1"));
        ECParameterSpec curve = ap.getParameterSpec(ECParameterSpec.class);
        KeyFactory kf = KeyFactory.getInstance("EC");
        PrivateKey mine = kf.generatePrivate(new ECPrivateKeySpec(new BigInteger(1, priv), curve));
        ECPoint point = new ECPoint(new BigInteger(1, Arrays.copyOfRange(from, 1, 33)), new BigInteger(1, Arrays.copyOfRange(from, 33, 65)));
        KeyAgreement ka = KeyAgreement.getInstance("ECDH");
        ka.init(mine);
        ka.doPhase(kf.generatePublic(new ECPublicKeySpec(point, curve)), true); // throws when the point is not on the curve

        byte[] ikm = hkdf(auth, ka.generateSecret(), join(ascii("WebPush: info\0"), pub, from), 32);
        byte[] key = hkdf(salt, ikm, ascii("Content-Encoding: aes128gcm\0"), 16);
        byte[] nonce = hkdf(salt, ikm, ascii("Content-Encoding: nonce\0"), 12);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, nonce));
        byte[] plain = c.doFinal(msg, 86, msg.length - 86); // one record; a changed message fails here
        int end = plain.length - 1;
        while (end >= 0 && plain[end] == 0) end--; // padding
        if (end < 0 || plain[end] != 2) throw new GeneralSecurityException("bad padding");
        return Arrays.copyOf(plain, end);
    }

    /** HKDF-SHA256 for at most 32 octets of output (one round). */
    private static byte[] hkdf(byte[] salt, byte[] ikm, byte[] info, int length) throws GeneralSecurityException {
        byte[] prk = hmac(salt, ikm);
        return Arrays.copyOf(hmac(prk, join(info, new byte[] {1})), length);
    }

    private static byte[] hmac(byte[] key, byte[] data) throws GeneralSecurityException {
        Mac m = Mac.getInstance("HmacSHA256");
        m.init(new SecretKeySpec(key, "HmacSHA256"));
        return m.doFinal(data);
    }

    private static byte[] ascii(String s) {
        return s.getBytes(StandardCharsets.US_ASCII);
    }

    private static byte[] join(byte[]... parts) {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        for (byte[] p : parts) o.write(p, 0, p.length);
        return o.toByteArray();
    }

    /** A number as exactly 32 octets, big end first. */
    private static byte[] fixed(BigInteger n) {
        byte[] b = n.toByteArray();
        byte[] out = new byte[32];
        int len = Math.min(b.length, 32);
        System.arraycopy(b, b.length - len, out, 32 - len, len);
        return out;
    }
}

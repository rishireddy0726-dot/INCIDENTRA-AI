package com.aegis.aegis_backend.monitoring;

import java.net.InetAddress;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class PublicAddressValidatorTest {

    private final PublicAddressValidator validator =
        new PublicAddressValidator();

    @Test
    void rejectsUnsafeAddresses() throws Exception {

        String[] blocked = {
            "0.0.0.0",
            "127.0.0.1",
            "10.0.0.1",
            "172.16.0.1",
            "172.31.255.255",
            "192.168.1.1",
            "169.254.169.254",
            "100.64.0.1",
            "100.127.255.255",
            "192.0.0.1",
            "192.0.2.1",
            "192.88.99.1",
            "198.18.0.1",
            "198.51.100.1",
            "203.0.113.1",
            "168.63.129.16",
            "224.0.0.1",
            "240.0.0.1",
            "255.255.255.255",
            "::1",
            "fc00::1",
            "fe80::1",
            "::ffff:127.0.0.1"
        };

        for (String ip : blocked) {
            assertFalse(
                validator.isPublic(
                    InetAddress.getByName(ip)), ip);
        }
    }

    @Test
    void acceptsPublicIPv4Addresses() throws Exception {

        String[] allowed = {
            "8.8.8.8",
            "1.1.1.1",
            "93.184.216.34"
        };

        for (String ip : allowed) {
            assertTrue(
                validator.isPublic(
                    InetAddress.getByName(ip)), ip);
        }
    }
}
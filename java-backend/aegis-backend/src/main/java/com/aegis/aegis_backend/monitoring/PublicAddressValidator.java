package com.aegis.aegis_backend.monitoring;

import java.net.InetAddress;
import java.net.Inet4Address;
import java.net.UnknownHostException;
import java.util.List;
import org.springframework.stereotype.Component;

@Component
public class PublicAddressValidator {

    public boolean isPublic(InetAddress address) {

        if (address == null ||
            address.isAnyLocalAddress() ||
            address.isLoopbackAddress() ||
            address.isLinkLocalAddress() ||
            address.isSiteLocalAddress() ||
            address.isMulticastAddress()) {
            return false;
        }

        // Initially support only public IPv4.
        // IPv6 remains disabled until separately validated.
        if (!(address instanceof Inet4Address)) {
            return false;
        }

        byte[] bytes = address.getAddress();

        int a = bytes[0] & 255;
        int b = bytes[1] & 255;
        int c = bytes[2] & 255;

        if (a == 0 || a == 10 || a == 127 || a >= 224)
            return false;

        if (a == 100 && b >= 64 && b <= 127)
            return false;

        if (a == 169 && b == 254)
            return false;

        if (a == 172 && b >= 16 && b <= 31)
            return false;

        if (a == 192 && b == 168)
            return false;

        if (a == 192 && b == 0)
            return false;

        if (a == 192 && b == 88 && c == 99)
            return false;

        if (a == 198 && (b == 18 || b == 19))
            return false;

        if (a == 198 && b == 51 && c == 100)
            return false;

        if (a == 203 && b == 0 && c == 113)
            return false;

        // Azure platform virtual address.
        if (a == 168 && b == 63 && c == 129 &&
            (bytes[3] & 255) == 16)
            return false;

        return true;
    }

    public List<InetAddress> resolvePublic(String hostname)
            throws UnknownHostException {

        InetAddress[] addresses =
            InetAddress.getAllByName(hostname);

        if (addresses.length == 0 || addresses.length > 32) {
            throw new IllegalArgumentException(
                "Unsupported DNS response");
        }

        for (InetAddress address : addresses) {
            if (!isPublic(address)) {
                throw new IllegalArgumentException(
                    "Unsafe or unsupported network address");
            }
        }

        return List.of(addresses);
    }
}
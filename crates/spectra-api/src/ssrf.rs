//! SSRF (Server-Side Request Forgery) guard for outbound requests and webhooks.
//!
//! Enforces:
//! - HTTPS only (blocks plain-text delivery / http)
//! - Single DNS resolution with IP validation
//! - Comprehensive CIDR blocklist (private, link-local, loopback, cloud metadata, testnet, multicast)
//! - Unpacking and validation of IPv4-mapped IPv6 addresses (`::ffff:0:0/96`)
//! - Rejection of internal domain suffixes (`.localhost`, `.local`, `.internal`)
//! - Refusal of automatic redirects to prevent redirect-based SSRF and DNS rebinding

use std::fmt;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};

/// Reasons an IP or destination is refused by the SSRF guard.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BlockReason {
    Loopback,
    PrivateNetwork,
    LinkLocal,
    CloudMetadata,
    Multicast,
    Unspecified,
    Broadcast,
    CarrierGradeNat,
    DocumentationOrTestNet,
    Benchmark,
    Reserved,
    InternalHostname,
}

impl fmt::Display for BlockReason {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Loopback => write!(f, "loopback address"),
            Self::PrivateNetwork => write!(f, "private network RFC 1918 / RFC 4193"),
            Self::LinkLocal => write!(f, "link-local address"),
            Self::CloudMetadata => write!(f, "cloud metadata service address"),
            Self::Multicast => write!(f, "multicast address"),
            Self::Unspecified => write!(f, "unspecified address"),
            Self::Broadcast => write!(f, "broadcast address"),
            Self::CarrierGradeNat => write!(f, "carrier-grade NAT RFC 6598"),
            Self::DocumentationOrTestNet => write!(f, "documentation / test-net address"),
            Self::Benchmark => write!(f, "benchmark network RFC 2544"),
            Self::Reserved => write!(f, "reserved / future-use address"),
            Self::InternalHostname => write!(f, "internal or reserved hostname"),
        }
    }
}

/// Errors returned by SSRF validation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SsrfError {
    InsecureScheme(String),
    MissingHost,
    InvalidPort,
    BlockedIp(IpAddr, BlockReason),
    BlockedHostname(String, BlockReason),
    DnsResolutionFailed(String),
    NoAddressesResolved,
    UrlParseError(String),
}

impl fmt::Display for SsrfError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InsecureScheme(s) => write!(f, "insecure scheme '{s}': only HTTPS is allowed"),
            Self::MissingHost => write!(f, "missing host in URL"),
            Self::InvalidPort => write!(f, "invalid port in URL"),
            Self::BlockedIp(ip, reason) => write!(f, "destination IP {ip} is blocked: {reason}"),
            Self::BlockedHostname(h, reason) => write!(f, "hostname '{h}' is blocked: {reason}"),
            Self::DnsResolutionFailed(msg) => write!(f, "DNS resolution failed: {msg}"),
            Self::NoAddressesResolved => write!(f, "no IP addresses resolved for host"),
            Self::UrlParseError(err) => write!(f, "URL parse error: {err}"),
        }
    }
}

impl std::error::Error for SsrfError {}

/// A validated outbound destination that has passed SSRF checks.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidatedTarget {
    pub host: String,
    pub port: u16,
    pub ip: IpAddr,
    pub original_url: String,
}

/// Validates an IPv4 address against SSRF rules.
pub fn check_ipv4(ip: Ipv4Addr) -> Result<(), BlockReason> {
    let octets = ip.octets();

    // 0.0.0.0/8 (This host on this network)
    if octets[0] == 0 {
        return Err(BlockReason::Unspecified);
    }

    // 127.0.0.0/8 (Loopback)
    if ip.is_loopback() {
        return Err(BlockReason::Loopback);
    }

    // 169.254.169.254 (Cloud metadata service)
    if octets == [169, 254, 169, 254] {
        return Err(BlockReason::CloudMetadata);
    }

    // 169.254.0.0/16 (Link-local)
    if ip.is_link_local() {
        return Err(BlockReason::LinkLocal);
    }

    // 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16 (RFC 1918 Private)
    if ip.is_private() {
        return Err(BlockReason::PrivateNetwork);
    }

    // 100.64.0.0/10 (Shared address space / Carrier-grade NAT RFC 6598)
    if octets[0] == 100 && (octets[1] & 0xC0) == 64 {
        return Err(BlockReason::CarrierGradeNat);
    }

    // 192.0.0.0/24 (IETF Protocol Assignments)
    if octets[0] == 192 && octets[1] == 0 && octets[2] == 0 {
        return Err(BlockReason::DocumentationOrTestNet);
    }

    // 192.0.2.0/24 (TEST-NET-1 RFC 5737)
    if octets[0] == 192 && octets[1] == 0 && octets[2] == 2 {
        return Err(BlockReason::DocumentationOrTestNet);
    }

    // 198.18.0.0/15 (Benchmarking RFC 2544)
    if octets[0] == 198 && (octets[1] & 0xFE) == 18 {
        return Err(BlockReason::Benchmark);
    }

    // 198.51.100.0/24 (TEST-NET-2 RFC 5737)
    if octets[0] == 198 && octets[1] == 51 && octets[2] == 100 {
        return Err(BlockReason::DocumentationOrTestNet);
    }

    // 203.0.113.0/24 (TEST-NET-3 RFC 5737)
    if octets[0] == 203 && octets[1] == 0 && octets[2] == 113 {
        return Err(BlockReason::DocumentationOrTestNet);
    }

    // 224.0.0.0/4 (Multicast RFC 5771)
    if ip.is_multicast() {
        return Err(BlockReason::Multicast);
    }

    // 255.255.255.255/32 (Broadcast)
    if ip.is_broadcast() {
        return Err(BlockReason::Broadcast);
    }

    // 240.0.0.0/4 (Reserved for future use RFC 1112)
    if octets[0] >= 240 {
        return Err(BlockReason::Reserved);
    }

    Ok(())
}

/// Validates an IPv6 address against SSRF rules.
pub fn check_ipv6(ip: Ipv6Addr) -> Result<(), BlockReason> {
    // Check IPv4-mapped IPv6 (::ffff:x.x.x.x)
    let segments = ip.segments();
    if segments[0] == 0
        && segments[1] == 0
        && segments[2] == 0
        && segments[3] == 0
        && segments[4] == 0
        && segments[5] == 0xffff
    {
        let ipv4 = Ipv4Addr::new(
            (segments[6] >> 8) as u8,
            (segments[6] & 0xff) as u8,
            (segments[7] >> 8) as u8,
            (segments[7] & 0xff) as u8,
        );
        return check_ipv4(ipv4);
    }

    // ::1/128 (Loopback)
    if ip.is_loopback() {
        return Err(BlockReason::Loopback);
    }

    // ::/128 (Unspecified)
    if ip.is_unspecified() {
        return Err(BlockReason::Unspecified);
    }

    // ff00::/8 (Multicast)
    if ip.is_multicast() {
        return Err(BlockReason::Multicast);
    }

    let octets = ip.octets();

    // fc00::/7 (Unique Local Address RFC 4193)
    if (octets[0] & 0xfe) == 0xfc {
        return Err(BlockReason::PrivateNetwork);
    }

    // fe80::/10 (Link-Local Unicast RFC 4291)
    if octets[0] == 0xfe && (octets[1] & 0xc0) == 0x80 {
        return Err(BlockReason::LinkLocal);
    }

    // 2001:db8::/32 (Documentation RFC 3849)
    if segments[0] == 0x2001 && segments[1] == 0x0db8 {
        return Err(BlockReason::DocumentationOrTestNet);
    }

    // 100::/64 (Discard Prefix RFC 6666)
    if segments[0] == 0x0100 && segments[1] == 0 && segments[2] == 0 && segments[3] == 0 {
        return Err(BlockReason::DocumentationOrTestNet);
    }

    // 64:ff9b::/96 (IPv4/IPv6 translation RFC 6052)
    if segments[0] == 0x0064
        && segments[1] == 0xff9b
        && segments[2] == 0
        && segments[3] == 0
        && segments[4] == 0
        && segments[5] == 0
    {
        let ipv4 = Ipv4Addr::new(
            (segments[6] >> 8) as u8,
            (segments[6] & 0xff) as u8,
            (segments[7] >> 8) as u8,
            (segments[7] & 0xff) as u8,
        );
        return check_ipv4(ipv4);
    }

    Ok(())
}

/// Checks an IP address (IPv4 or IPv6) against SSRF rules.
pub fn check_ip(ip: IpAddr) -> Result<(), BlockReason> {
    match ip {
        IpAddr::V4(v4) => check_ipv4(v4),
        IpAddr::V6(v6) => check_ipv6(v6),
    }
}

/// Checks whether a hostname is an internal or reserved name.
#[allow(clippy::case_sensitive_file_extension_comparisons)]
pub fn check_hostname(host: &str) -> Result<(), BlockReason> {
    let lower = host.trim().to_ascii_lowercase();

    if lower == "localhost"
        || lower.ends_with(".localhost")
        || lower.ends_with(".local")
        || lower.ends_with(".internal")
        || lower.ends_with(".arpa")
        || lower == "metadata.google.internal"
        || lower == "instance-data"
    {
        return Err(BlockReason::InternalHostname);
    }

    Ok(())
}

/// Validates a target URL against SSRF policy and resolves its IP address.
///
/// Ensures:
/// 1. Scheme is strictly HTTPS (Decision 5 in task plan).
/// 2. Host is present and not an internal/reserved domain name.
/// 3. Resolves DNS once.
/// 4. Every resolved IP address is verified against private and link-local ranges.
/// 5. Returns the chosen pinned IP address to guard against DNS rebinding.
pub async fn validate_and_resolve_url(target_url: &str) -> Result<ValidatedTarget, SsrfError> {
    let parsed = reqwest::Url::parse(target_url).map_err(|e| SsrfError::UrlParseError(e.to_string()))?;

    // 1. Check scheme: HTTPS only
    if parsed.scheme() != "https" {
        return Err(SsrfError::InsecureScheme(parsed.scheme().to_string()));
    }

    // 2. Check host
    let host = parsed.host_str().ok_or(SsrfError::MissingHost)?;
    check_hostname(host).map_err(|reason| SsrfError::BlockedHostname(host.to_string(), reason))?;

    let port = parsed.port_or_known_default().ok_or(SsrfError::InvalidPort)?;

    // 3. If host is already an IP literal, validate directly
    if let Ok(ip) = host.parse::<IpAddr>() {
        check_ip(ip).map_err(|reason| SsrfError::BlockedIp(ip, reason))?;
        return Ok(ValidatedTarget {
            host: host.to_string(),
            port,
            ip,
            original_url: target_url.to_string(),
        });
    }

    // Also handle IPv6 bracketed literal if present
    let clean_host = host.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = clean_host.parse::<IpAddr>() {
        check_ip(ip).map_err(|reason| SsrfError::BlockedIp(ip, reason))?;
        return Ok(ValidatedTarget {
            host: host.to_string(),
            port,
            ip,
            original_url: target_url.to_string(),
        });
    }

    // 4. Resolve DNS once
    let addrs: Vec<SocketAddr> = tokio::net::lookup_host((host, port))
        .await
        .map_err(|e| SsrfError::DnsResolutionFailed(e.to_string()))?
        .collect();

    if addrs.is_empty() {
        return Err(SsrfError::NoAddressesResolved);
    }

    // 5. Verify every resolved address to prevent dual-homed / multi-A rebinding
    for addr in &addrs {
        let ip = addr.ip();
        check_ip(ip).map_err(|reason| SsrfError::BlockedIp(ip, reason))?;
    }

    // Pin the first resolved address
    let pinned_ip = addrs[0].ip();

    Ok(ValidatedTarget { host: host.to_string(), port, ip: pinned_ip, original_url: target_url.to_string() })
}

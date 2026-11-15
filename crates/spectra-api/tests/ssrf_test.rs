//! SSRF Guard Unit and Integration Tests (M32 Task 1).

use spectra_api::ssrf::{
    check_hostname, check_ipv4, check_ipv6, validate_and_resolve_url, BlockReason, SsrfError,
};
use std::net::{Ipv4Addr, Ipv6Addr};

#[test]
fn test_block_ipv4_loopback() {
    let loopbacks = ["127.0.0.1", "127.0.0.2", "127.255.255.254", "127.1.2.3"];
    for ip_str in loopbacks {
        let ip: Ipv4Addr = ip_str.parse().unwrap();
        assert_eq!(check_ipv4(ip), Err(BlockReason::Loopback), "Failed for {ip_str}");
    }
}

#[test]
fn test_block_ipv4_private() {
    let privates = [
        "10.0.0.1",
        "10.255.255.255",
        "172.16.0.1",
        "172.24.1.1",
        "172.31.255.255",
        "192.168.0.1",
        "192.168.1.100",
        "192.168.255.255",
    ];
    for ip_str in privates {
        let ip: Ipv4Addr = ip_str.parse().unwrap();
        assert_eq!(check_ipv4(ip), Err(BlockReason::PrivateNetwork), "Failed for {ip_str}");
    }
}

#[test]
fn test_block_ipv4_cloud_metadata_and_link_local() {
    let meta: Ipv4Addr = "169.254.169.254".parse().unwrap();
    assert_eq!(check_ipv4(meta), Err(BlockReason::CloudMetadata));

    let link_local: Ipv4Addr = "169.254.1.1".parse().unwrap();
    assert_eq!(check_ipv4(link_local), Err(BlockReason::LinkLocal));
}

#[test]
fn test_block_ipv4_special_ranges() {
    // Unspecified
    let unspec: Ipv4Addr = "0.0.0.0".parse().unwrap();
    assert_eq!(check_ipv4(unspec), Err(BlockReason::Unspecified));

    // Carrier-Grade NAT (100.64.0.0/10)
    let cgnat: Ipv4Addr = "100.64.0.1".parse().unwrap();
    assert_eq!(check_ipv4(cgnat), Err(BlockReason::CarrierGradeNat));

    // Test nets & documentation
    let test1: Ipv4Addr = "192.0.2.1".parse().unwrap();
    assert_eq!(check_ipv4(test1), Err(BlockReason::DocumentationOrTestNet));
    let test2: Ipv4Addr = "198.51.100.5".parse().unwrap();
    assert_eq!(check_ipv4(test2), Err(BlockReason::DocumentationOrTestNet));
    let test3: Ipv4Addr = "203.0.113.99".parse().unwrap();
    assert_eq!(check_ipv4(test3), Err(BlockReason::DocumentationOrTestNet));

    // Benchmark network (198.18.0.0/15)
    let bench: Ipv4Addr = "198.18.0.1".parse().unwrap();
    assert_eq!(check_ipv4(bench), Err(BlockReason::Benchmark));

    // Multicast & Broadcast & Reserved
    let mcast: Ipv4Addr = "224.0.0.1".parse().unwrap();
    assert_eq!(check_ipv4(mcast), Err(BlockReason::Multicast));
    let bcast: Ipv4Addr = "255.255.255.255".parse().unwrap();
    assert_eq!(check_ipv4(bcast), Err(BlockReason::Broadcast));
    let reserved: Ipv4Addr = "240.0.0.1".parse().unwrap();
    assert_eq!(check_ipv4(reserved), Err(BlockReason::Reserved));
}

#[test]
fn test_allow_ipv4_public() {
    let publics = ["1.1.1.1", "8.8.8.8", "93.184.216.34", "151.101.1.69"];
    for ip_str in publics {
        let ip: Ipv4Addr = ip_str.parse().unwrap();
        assert!(check_ipv4(ip).is_ok(), "Expected public {ip_str} to be allowed");
    }
}

#[test]
fn test_block_ipv6_ranges() {
    // Loopback
    let loopback: Ipv6Addr = "::1".parse().unwrap();
    assert_eq!(check_ipv6(loopback), Err(BlockReason::Loopback));

    // Unspecified
    let unspec: Ipv6Addr = "::".parse().unwrap();
    assert_eq!(check_ipv6(unspec), Err(BlockReason::Unspecified));

    // Link-local
    let link_local: Ipv6Addr = "fe80::1".parse().unwrap();
    assert_eq!(check_ipv6(link_local), Err(BlockReason::LinkLocal));

    // Unique Local (ULA)
    let ula1: Ipv6Addr = "fc00::1".parse().unwrap();
    assert_eq!(check_ipv6(ula1), Err(BlockReason::PrivateNetwork));
    let ula2: Ipv6Addr = "fd12:3456:789a::1".parse().unwrap();
    assert_eq!(check_ipv6(ula2), Err(BlockReason::PrivateNetwork));

    // Multicast
    let mcast: Ipv6Addr = "ff02::1".parse().unwrap();
    assert_eq!(check_ipv6(mcast), Err(BlockReason::Multicast));

    // Documentation
    let doc: Ipv6Addr = "2001:db8::1".parse().unwrap();
    assert_eq!(check_ipv6(doc), Err(BlockReason::DocumentationOrTestNet));
}

#[test]
fn test_block_ipv4_mapped_ipv6() {
    // IPv4-mapped loopback ::ffff:127.0.0.1
    let mapped_loopback: Ipv6Addr = "::ffff:127.0.0.1".parse().unwrap();
    assert_eq!(check_ipv6(mapped_loopback), Err(BlockReason::Loopback));

    // IPv4-mapped cloud metadata ::ffff:169.254.169.254
    let mapped_meta: Ipv6Addr = "::ffff:169.254.169.254".parse().unwrap();
    assert_eq!(check_ipv6(mapped_meta), Err(BlockReason::CloudMetadata));

    // IPv4-mapped private ::ffff:10.0.0.1
    let mapped_private: Ipv6Addr = "::ffff:10.0.0.1".parse().unwrap();
    assert_eq!(check_ipv6(mapped_private), Err(BlockReason::PrivateNetwork));

    // IPv4-mapped public ::ffff:1.1.1.1 should be allowed
    let mapped_public: Ipv6Addr = "::ffff:1.1.1.1".parse().unwrap();
    assert!(check_ipv6(mapped_public).is_ok());
}

#[test]
fn test_block_internal_hostnames() {
    let hosts = [
        "localhost",
        "api.localhost",
        "service.local",
        "cluster.internal",
        "metadata.google.internal",
        "instance-data",
    ];
    for h in hosts {
        assert_eq!(check_hostname(h), Err(BlockReason::InternalHostname), "Failed for host {h}");
    }

    assert!(check_hostname("example.com").is_ok());
    assert!(check_hostname("api.github.com").is_ok());
}

#[tokio::test]
async fn test_validate_scheme_https_only() {
    let res = validate_and_resolve_url("http://example.com/webhook").await;
    match res {
        Err(SsrfError::InsecureScheme(s)) => assert_eq!(s, "http"),
        other => panic!("Expected InsecureScheme error, got {other:?}"),
    }

    let ftp_res = validate_and_resolve_url("ftp://example.com/file").await;
    assert!(matches!(ftp_res, Err(SsrfError::InsecureScheme(_))));
}

#[tokio::test]
async fn test_validate_literal_private_ips_rejected() {
    let cases = [
        "https://127.0.0.1/notify",
        "https://10.0.0.5:8443/webhook",
        "https://169.254.169.254/latest/meta-data",
        "https://192.168.1.1/admin",
        "https://[::1]/webhook",
        "https://[fe80::1]/alert",
    ];
    for url in cases {
        let res = validate_and_resolve_url(url).await;
        assert!(res.is_err(), "Expected {url} to be blocked by SSRF guard");
    }
}

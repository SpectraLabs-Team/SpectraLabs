-- M24 / M1: Add Binance and Yahoo Finance to supported data provider connectors.
ALTER TABLE data_provider_configs DROP CONSTRAINT IF EXISTS data_provider_configs_provider_check;
ALTER TABLE data_provider_configs ADD CONSTRAINT data_provider_configs_provider_check
    CHECK (provider IN ('fake', 'alpaca', 'binance', 'yahoo'));

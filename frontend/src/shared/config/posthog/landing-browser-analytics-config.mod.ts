import type { LandingSiteEnvironment } from "#/domains/landing/landing-site-environment.mod";

interface LandingPostHogInitOptions {
  api_host: string;
  autocapture: false;
  capture_exceptions: false;
  capture_pageleave: false;
  capture_pageview: false;
  capture_performance: { web_vitals: true; web_vitals_attribution: false };
  cookieless_mode: "always";
  custom_personal_data_properties: ["email"];
  debug: boolean;
  defaults: "2026-08-30";
  disable_external_dependency_loading: true;
  disable_session_recording: true;
  mask_personal_data_properties: true;
  opt_out_useragent_filter: boolean;
  person_profiles: "never";
  ui_host: string;
}

export interface LandingBrowserAnalyticsConfig {
  apiKey: string;
  authorizedHost: string;
  debug: boolean;
  heroVariant: string;
  options: LandingPostHogInitOptions;
  siteEnvironment: LandingSiteEnvironment;
}

import type {NextConfig} from "next";
import {PHASE_DEVELOPMENT_SERVER} from "next/constants";

export default function nextConfig(phase: string): NextConfig {
  return {
    output: "standalone",
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next",
    experimental: {
      // Keep the proxy buffer above the backend's 50 MiB course upload limit.
      proxyClientMaxBodySize: "52mb",
    },
    redirects: async () => [
      {source: "/simulator/assignments", destination: "/sweatbox/staff", permanent: false},
      {source: "/simulator/mentee/assignments", destination: "/sweatbox/staff", permanent: false},
      {source: "/sweatbox/assignments", destination: "/sweatbox/staff", permanent: false},
      {source: "/sweatbox/mentee/assignments", destination: "/sweatbox/staff", permanent: false},
      {source: "/simulator", destination: "/sweatbox", permanent: true},
      {source: "/simulator/:section(staff|mentee|spectator|join|scenarios|replays|about|changelog|endless)/:path*", destination: "/sweatbox/:section/:path*", permanent: true},
      {source: "/exams/courses", destination: "/ground-school", permanent: true},
      {source: "/exams/courses/:path*", destination: "/ground-school/:path*", permanent: true},
    ],
    // Keep source routes and static assets stable while exposing Sweatbox URLs.
    rewrites: async () => [
      ...(phase === PHASE_DEVELOPMENT_SERVER
        ? [{source: "/shared-data/:path*", destination: "https://www.atcmh.org/shared-data/:path*"}] : []),
      {source: "/sweatbox/:path*", destination: "/simulator/:path*"},
    ],
  };
}

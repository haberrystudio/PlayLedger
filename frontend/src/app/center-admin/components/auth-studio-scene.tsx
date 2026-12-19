"use client";

import "../../_landing/landing.css";
import { LiveFloorDemo } from "../../_landing/live-floor-demo";

interface AuthStudioSceneProps {
  variant: "register" | "login";
}

export function AuthStudioScene({ variant }: AuthStudioSceneProps) {
  return (
    <div className="lx-hero pl pl-auth" aria-hidden="true">
      <div className="pl-glow" />
      <div className="pl-floorgrid" />
      <p>
        {variant === "login" ? "Run" : "Open"}
        <br />
        <span className="pl-hot">the floor.</span>
      </p>
      <div className="pl-auth-demo">
        <LiveFloorDemo />
      </div>
      <ul>
        <li>Every station</li>
        <li>Every minute</li>
        <li>Every rupee</li>
      </ul>
    </div>
  );
}

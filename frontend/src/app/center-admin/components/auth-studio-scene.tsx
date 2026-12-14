"use client";

interface AuthStudioSceneProps {
  variant: "register" | "login";
}

export function AuthStudioScene({ variant }: AuthStudioSceneProps) {
  return (
    <div className="lx-hero" aria-hidden="true">
      <p>
        {variant === "login" ? "Run" : "Open"}
        <br />
        the floor.
      </p>
      <ul>
        <li>Every station</li>
        <li>Every minute</li>
        <li>Every rupee</li>
      </ul>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  cancelGoogleOnboardingAction,
  checkRegisterEmailAction,
  completeGoogleRegisterAction,
  requestRegisterOtpAction,
  resendRegisterOtpAction,
  verifyRegisterOtpAction,
} from "../actions";
import { COUNTRIES, LOCATION_DATA, PHONE_COUNTRY_CODES } from "../data/locations";
import { GoogleAuthButton } from "../components/google-auth-button";
import { SearchableSelect } from "../components/searchable-select";

export function CenterRegisterForm({
  googleProfile = null,
}: {
  googleProfile?: { email: string; name: string } | null;
}) {
  const [step, setStep] = useState<"details" | "otp">("details");
  const [form, setForm] = useState({
    centerName: "",
    name: googleProfile?.name ?? "",
    email: googleProfile?.email ?? "",
    countryCode: "+91",
    phone: "",
    country: "India",
    state: "",
    district: "",
    password: "",
    confirmPassword: "",
  });
  const [otp, setOtp] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [isRequesting, setIsRequesting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [emailStatus, setEmailStatus] = useState<"idle" | "checking" | "available" | "registered">("idle");

  const isBusy = isRequesting || isResending || isVerifying;

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (step !== "details" || googleProfile) return;
    const cleanEmail = form.email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setEmailStatus("idle");
      return;
    }

    let cancelled = false;
    setEmailStatus("checking");
    const timer = setTimeout(async () => {
      const res = await checkRegisterEmailAction(cleanEmail);
      if (cancelled) return;
      if (!res.valid) {
        setEmailStatus("idle");
        return;
      }
      setEmailStatus(res.registered ? "registered" : "available");
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [form.email, step]);

  const statesForCountry = Object.keys(LOCATION_DATA[form.country] || {});
  const districtsForState = form.state ? LOCATION_DATA[form.country]?.[form.state] || [] : [];

  const phoneCodeOptions = useMemo(
    () =>
      PHONE_COUNTRY_CODES.map((c) => ({
        value: `${c.code}|${c.country}`,
        label: c.country,
        badge: c.flag,
        meta: c.code,
        searchText: `${c.country} ${c.code}`,
      })),
    []
  );

  const selectedPhoneOptionValue = useMemo(() => {
    const matchByCountry = PHONE_COUNTRY_CODES.find(
      (c) => c.code === form.countryCode && c.country === form.country
    );
    const matchByCode = PHONE_COUNTRY_CODES.find((c) => c.code === form.countryCode);
    const found = matchByCountry || matchByCode || PHONE_COUNTRY_CODES[0];
    return `${found.code}|${found.country}`;
  }, [form.countryCode, form.country]);

  const countryOptions = useMemo(
    () =>
      COUNTRIES.map((c) => {
        const flag = PHONE_COUNTRY_CODES.find((p) => p.country === c)?.flag;
        return {
          value: c,
          label: c,
          badge: flag,
        };
      }),
    []
  );

  const stateOptions = useMemo(
    () => statesForCountry.map((st) => ({ value: st, label: st })),
    [statesForCountry]
  );

  const districtOptions = useMemo(
    () => districtsForState.map((d) => ({ value: d, label: d })),
    [districtsForState]
  );

  const inputCls =
    "w-full rounded-full border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs sm:text-sm text-zinc-50 placeholder:text-zinc-400 outline-none focus:border-[#c8f031] focus:ring-2 focus:ring-[#c8f031]/30 transition";

  const handleCountryChange = (nextCountry: string) => {
    const matchingCode = PHONE_COUNTRY_CODES.find((c) => c.country === nextCountry)?.code;
    setForm((prev) => ({
      ...prev,
      country: nextCountry,
      state: "",
      district: "",
      ...(matchingCode ? { countryCode: matchingCode } : {}),
    }));
  };

  const handleStateChange = (nextState: string) => {
    setForm((prev) => ({
      ...prev,
      state: nextState,
      district: "",
    }));
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setError("");
    setInfo("");

    if (!googleProfile && emailStatus === "registered") {
      setError("This email is already registered. Please log in instead.");
      return;
    }
    if (!/^\d{10}$/.test(form.phone)) {
      setError("Please enter a valid 10-digit phone number.");
      return;
    }
    if (!form.country || !form.state || !form.district) {
      setError("Please select your country, state, and district.");
      return;
    }
    if (!googleProfile) {
      if (form.password.length < 8) {
        setError("Password must be at least 8 characters.");
        return;
      }
      if (form.password !== form.confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    setIsRequesting(true);
    try {
      if (googleProfile) {
        const res = await completeGoogleRegisterAction({
          centerName: form.centerName,
          name: form.name,
          countryCode: form.countryCode,
          phone: form.phone,
          country: form.country,
          state: form.state,
          district: form.district,
        });
        if (res && !res.ok) {
          setError(res.error);
        }
        return;
      }

      const res = await requestRegisterOtpAction({
        centerName: form.centerName,
        name: form.name,
        email: form.email,
        countryCode: form.countryCode,
        phone: form.phone,
        country: form.country,
        state: form.state,
        district: form.district,
        password: form.password,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setOtp("");
      setStep("otp");
      setResendCooldown(30);
      setInfo(`6-digit OTP sent to ${res.email}`);
    } catch (err: any) {
      setError(err?.message || "Failed to send OTP email.");
    } finally {
      setIsRequesting(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || isBusy) return;
    setError("");
    setInfo("");
    setIsResending(true);
    try {
      const res = await resendRegisterOtpAction({
        email: form.email,
        centerName: form.centerName,
        name: form.name,
        countryCode: form.countryCode,
        phone: form.phone,
        country: form.country,
        state: form.state,
        district: form.district,
        password: form.password,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setOtp("");
      setResendCooldown(30);
      setInfo(`Fresh OTP sent to ${res.email}`);
    } catch (err: any) {
      setError(err?.message || "Failed to resend OTP.");
    } finally {
      setIsResending(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setError("");
    const cleanOtp = otp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setError("Please enter the 6-digit verification code.");
      return;
    }

    setIsVerifying(true);
    try {
      const res = await verifyRegisterOtpAction({ email: form.email, otp: cleanOtp });
      if (res && !res.ok) {
        setError(res.error);
        if (/expired|too many|request a new/i.test(res.error)) {
          setResendCooldown(0);
        }
      }
    } catch (err: any) {
      if (err?.digest?.startsWith("NEXT_REDIRECT")) throw err;
      setError(err?.message || "Invalid or expired OTP code.");
    } finally {
      setIsVerifying(false);
    }
  };

  if (step === "otp") {
    return (
      <form onSubmit={handleVerifyOtp} className="space-y-3 w-full">
        <div className="rounded-2xl bg-[#161616] border border-[#171717] px-4 py-2.5 text-center">
          <p className="text-xs font-semibold text-zinc-100">
            Check your inbox for a 6-digit OTP
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5 truncate">
            Sent to <strong className="text-zinc-100">{form.email}</strong>
          </p>
        </div>

        <input
          id="otp"
          name="otp"
          type="text"
          inputMode="numeric"
          maxLength={6}
          required
          autoFocus
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="Enter 6-digit OTP"
          aria-label="6-digit verification code"
          className="w-full rounded-full border border-zinc-800 bg-zinc-900 px-5 py-2.5 text-center font-mono text-lg font-bold tracking-[0.45em] text-zinc-50 placeholder:text-zinc-400 placeholder:text-xs placeholder:font-sans placeholder:tracking-normal outline-none focus:border-[#c8f031] focus:ring-2 focus:ring-[#c8f031]/30 transition"
        />

        {info && !error && (
          <p className="text-[11px] text-[#e3f98a] text-center font-medium">
            {info}
          </p>
        )}

        {error && (
          <p
            className="text-xs text-red-600 text-center font-medium bg-red-50 border border-red-200 rounded-full py-1 px-3"
            role="alert"
          >
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={isBusy}
          className="w-full rounded-full bg-[#c8f031] hover:bg-[#c8f031] active:scale-[0.99] text-zinc-950 font-semibold py-2.5 text-sm transition shadow-sm cursor-pointer disabled:opacity-60"
        >
          {isVerifying ? "Verifying OTP…" : "Verify & Create account"}
        </button>

        <div className="flex items-center justify-between text-[11px] px-2 pt-0.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setStep("details");
              setError("");
              setInfo("");
              setOtp("");
            }}
            className="text-zinc-500 hover:text-zinc-100 font-medium cursor-pointer disabled:opacity-50"
          >
            ← Edit email / details
          </button>
          <button
            type="button"
            disabled={resendCooldown > 0 || isBusy}
            onClick={handleResendOtp}
            className="text-[#e3f98a] hover:text-[#e3f98a] font-semibold disabled:text-zinc-400 disabled:cursor-not-allowed cursor-pointer"
          >
            {isResending
              ? "Resending OTP…"
              : resendCooldown > 0
              ? `Resend in ${resendCooldown}s`
              : "Resend OTP"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={handleRequestOtp} className="space-y-2.5 w-full">
      {googleProfile && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 px-3.5 py-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] text-[#e3f98a] font-semibold">
              Google account verified
            </p>
            <p className="text-xs text-zinc-200 truncate">{googleProfile.email}</p>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void cancelGoogleOnboardingAction()}
            className="text-[11px] text-zinc-400 hover:text-zinc-100 font-medium shrink-0 cursor-pointer disabled:opacity-50"
          >
            Switch
          </button>
        </div>
      )}

      {/* Row 1: Center Name & Admin Name */}
      <div className="grid grid-cols-2 gap-2">
        <input
          id="centerName"
          name="centerName"
          type="text"
          maxLength={120}
          required
          value={form.centerName}
          onChange={(e) => setForm({ ...form, centerName: e.target.value })}
          placeholder="Gaming center name"
          aria-label="Gaming center name"
          className={inputCls}
        />
        <input
          id="name"
          name="name"
          type="text"
          maxLength={100}
          required
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="Admin full name"
          aria-label="Admin full name"
          className={inputCls}
        />
      </div>

      {/* Row 2: Email & Country Code + Phone Number */}
      <div className={`grid grid-cols-1 ${googleProfile ? "" : "sm:grid-cols-2"} gap-2`}>
        {!googleProfile && (
          <div className="relative">
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="Email address"
              aria-label="Email address"
              aria-invalid={emailStatus === "registered"}
              className={`w-full rounded-full border bg-zinc-900 pl-3.5 pr-8 py-2 text-xs sm:text-sm text-zinc-50 placeholder:text-zinc-400 outline-none transition ${
                emailStatus === "registered"
                  ? "border-amber-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-200"
                  : emailStatus === "available"
                  ? "border-[#c8f031] focus:border-[#c8f031] focus:ring-2 focus:ring-[#c8f031]/30"
                  : "border-zinc-800 focus:border-[#c8f031] focus:ring-2 focus:ring-[#c8f031]/30"
              }`}
            />
            {emailStatus === "checking" && (
              <span
                title="Checking email availability…"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 border-zinc-700 border-t-[#c8f031] animate-spin"
              />
            )}
            {emailStatus === "available" && (
              <span
                title="Email available"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#d2f55a]"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" d="M5 13l4 4L19 7" />
                </svg>
              </span>
            )}
            {emailStatus === "registered" && (
              <span
                title="Email already registered"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-amber-500"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M12 9v3.75m0 3.75h.008v.008H12v-.008zm9.303-1.624c.866 1.5-.217 3.374-1.948 3.374H4.645c-1.73 0-2.813-1.874-1.948-3.374L10.052 3.378c.866-1.5 3.032-1.5 3.898 0l7.353 12.748z" />
                </svg>
              </span>
            )}
          </div>
        )}

        <div className="flex items-center w-full rounded-full border border-zinc-800 bg-zinc-900 overflow-hidden focus-within:border-[#c8f031] focus-within:ring-2 focus-within:ring-[#c8f031]/30 transition">
          <SearchableSelect
            id="countryCode"
            ariaLabel="Phone country code"
            variant="phone-prefix"
            value={selectedPhoneOptionValue}
            onChange={(val) => {
              const dialCode = val.split("|")[0] || "+91";
              setForm({ ...form, countryCode: dialCode });
            }}
            options={phoneCodeOptions}
            searchPlaceholder="Search country or +91…"
            menuMinWidth={240}
          />
          <input
            id="phone"
            name="phone"
            type="tel"
            inputMode="numeric"
            minLength={10}
            maxLength={10}
            pattern="\d{10}"
            required
            value={form.phone}
            onChange={(e) =>
              setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })
            }
            placeholder="10-digit number"
            aria-label="Phone number"
            className="w-full px-3 py-2 text-xs sm:text-sm text-zinc-50 placeholder:text-zinc-400 outline-none bg-transparent"
          />
        </div>
      </div>

      {/* Row 3: Country (India default) -> State -> District */}
      <div className="grid grid-cols-3 gap-2">
        <SearchableSelect
          id="country"
          ariaLabel="Country"
          value={form.country}
          onChange={handleCountryChange}
          options={countryOptions}
          placeholder="Country"
          searchPlaceholder="Search country…"
          menuMinWidth={210}
        />

        <SearchableSelect
          id="state"
          ariaLabel="State"
          value={form.state}
          onChange={handleStateChange}
          options={stateOptions}
          placeholder="Select State"
          searchPlaceholder="Search state…"
          menuMinWidth={220}
        />

        <SearchableSelect
          id="district"
          ariaLabel="District"
          disabled={!form.state}
          value={form.district}
          onChange={(nextDistrict) => setForm({ ...form, district: nextDistrict })}
          options={districtOptions}
          placeholder={form.state ? "Select District" : "District"}
          searchPlaceholder="Search district…"
          menuMinWidth={220}
        />
      </div>

      {/* Row 4: Password & Confirm Password */}
      {!googleProfile && (
      <div className="grid grid-cols-2 gap-2">
        <div className="relative">
          <input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="Password (8+ chars)"
            aria-label="Password"
            className="w-full rounded-full border border-zinc-800 bg-zinc-900 pl-3.5 pr-9 py-2 text-xs sm:text-sm text-zinc-50 placeholder:text-zinc-400 outline-none focus:border-[#c8f031] focus:ring-2 focus:ring-[#c8f031]/30 transition"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-300 p-1"
          >
            {showPassword ? (
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
              </svg>
            ) : (
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
            )}
          </button>
        </div>

        <div className="relative">
          <input
            id="confirmPassword"
            name="confirmPassword"
            type={showConfirm ? "text" : "password"}
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
            value={form.confirmPassword}
            onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
            placeholder="Confirm password"
            aria-label="Confirm password"
            className="w-full rounded-full border border-zinc-800 bg-zinc-900 pl-3.5 pr-9 py-2 text-xs sm:text-sm text-zinc-50 placeholder:text-zinc-400 outline-none focus:border-[#c8f031] focus:ring-2 focus:ring-[#c8f031]/30 transition"
          />
          <button
            type="button"
            onClick={() => setShowConfirm((v) => !v)}
            aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-300 p-1"
          >
            {showConfirm ? (
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
              </svg>
            ) : (
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
            )}
          </button>
        </div>
      </div>
      )}

      {!googleProfile && emailStatus === "registered" && (
        <div
          className="text-xs text-amber-800 text-center font-medium bg-amber-50 border border-amber-200 rounded-full py-1 px-3 flex items-center justify-center gap-1.5"
          role="alert"
        >
          <span>This email is already registered.</span>
          <Link
            href="/center-admin/login"
            className="text-[#e3f98a] hover:text-[#d2f55a] font-bold underline"
          >
            Log in →
          </Link>
        </div>
      )}

      {error && (googleProfile || emailStatus !== "registered") && (
        <p
          className="text-xs text-red-600 text-center font-medium bg-red-50 border border-red-200 rounded-full py-1 px-3"
          role="alert"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={isBusy}
        className="w-full rounded-full bg-[#c8f031] hover:bg-[#c8f031] active:scale-[0.99] text-zinc-950 font-semibold py-2.5 text-sm transition shadow-sm cursor-pointer disabled:opacity-60"
      >
        {googleProfile
          ? isRequesting
            ? "Creating account…"
            : "Create account with Google"
          : isRequesting
          ? "Sending OTP…"
          : "Send OTP & Continue"}
      </button>

      {!googleProfile && (
        <GoogleAuthButton
          mode="register"
          compact
          disabled={isBusy}
          onError={setError}
        />
      )}
    </form>
  );
}

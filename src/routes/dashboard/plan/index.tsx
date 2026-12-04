import { API_BASE } from "~/lib/api";
import { component$, useSignal, useVisibleTask$, $ } from "@builder.io/qwik";
import type { DocumentHead } from "@builder.io/qwik-city";

interface PlanUserState {
    email: string | null;
    firstName: string;
    isPro: boolean;
    proPlan: string | null;
    proExpiresAt: string | null;
}

const getAuthTokenCookie = () => {
    if (typeof document === "undefined") return null;
    const value = `; ${document.cookie}`;
    const parts = value.split("; zenthra_auth_token=");
    if (parts.length === 2) return parts.pop()?.split(";").shift() || null;
    return null;
};

export default component$(() => {
    const userState = useSignal<PlanUserState | null>(null);
    const isLoading = useSignal(true);
    const busyAction = useSignal<string | null>(null);
    const actionError = useSignal<string | null>(null);

    useVisibleTask$(async () => {
        const token = getAuthTokenCookie();
        if (!token) {
            isLoading.value = false;
            return;
        }
        try {
            const res = await fetch(`${API_BASE}/api/auth/me`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (res.ok) {
                const data = await res.json();
                userState.value = {
                    email: data.user?.email || data.user?.phoneNumber || null,
                    firstName: data.user?.firstName || "Creator",
                    isPro: Boolean(data.user?.isPro),
                    proPlan: data.user?.proPlan || null,
                    proExpiresAt: data.user?.proExpiresAt || null,
                };
            }
        } catch {
            // Fall back to guest state
        } finally {
            isLoading.value = false;
        }
    });

    const startCheckout = $(async (productId: string, planSlug: "monthly" | "annual" | "lifetime") => {
        actionError.value = null;
        const token = getAuthTokenCookie();
        if (!token) {
            window.location.href = `/products/after-motion/pricing?plan=${planSlug}`;
            return;
        }

        busyAction.value = planSlug;
        try {
            const res = await fetch(`${API_BASE}/api/billing/checkout`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    productId,
                    returnUrl: "https://zenthralabs.dev/products/after-motion/pricing?checkout=success",
                }),
            });
            const data = await res.json();
            if (res.ok && data.transactionId) {
                window.location.href = `/products/after-motion/pricing?_ptxn=${encodeURIComponent(data.transactionId)}&plan=${planSlug}`;
            } else if (res.ok && data.checkoutUrl) {
                window.location.href = data.checkoutUrl;
            } else {
                actionError.value = data.error || "Unable to start checkout session right now.";
            }
        } catch {
            actionError.value = "Network error while starting checkout. Please try again.";
        } finally {
            busyAction.value = null;
        }
    });

    const openBillingPortal = $(async () => {
        actionError.value = null;
        const token = getAuthTokenCookie();
        if (!token) {
            window.location.href = "/auth/signin";
            return;
        }

        busyAction.value = "portal";
        try {
            const res = await fetch(`${API_BASE}/api/billing/portal`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            const data = await res.json();
            if (res.ok && data.portalUrl) {
                window.open(data.portalUrl, "_blank", "noopener,noreferrer");
            } else {
                actionError.value = data.error || "Unable to open billing portal right now.";
            }
        } catch {
            actionError.value = "Failed to connect to billing portal.";
        } finally {
            busyAction.value = null;
        }
    });

    const normalizedPlan = (userState.value?.proPlan || "").toUpperCase();
    const isPro = Boolean(userState.value?.isPro);
    const planDisplayName = !isPro
        ? "After Motion Starter"
        : normalizedPlan === "LIFETIME"
            ? "After Motion Pro · Lifetime"
            : normalizedPlan === "ANNUAL"
                ? "After Motion Pro · Annual"
                : "After Motion Pro · Monthly";

    const renewalLabel = !isPro
        ? "Free forever tier"
        : normalizedPlan === "LIFETIME"
            ? "Lifetime license · Never expires"
            : userState.value?.proExpiresAt
                ? `Active through ${new Date(userState.value.proExpiresAt).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                    timeZone: "Asia/Kolkata",
                })}`
                : "Active subscription";

    return (
        <div class="space-y-6 transition-colors duration-200">
            {/* Header */}
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#c6c5d3] dark:border-[#1e2030] pb-4">
                <div>
                    <h1 class="font-['Syne',sans-serif] text-2xl font-bold text-[#1b1b21] dark:text-white tracking-tight">
                        After Motion Subscription &amp; Plan
                    </h1>
                    <p class="text-xs text-[#454651] dark:text-[#94a3b8] mt-1">
                        View your active After Motion Pro status, upgrade plans, or manage Paddle billing &amp; receipts.
                    </p>
                </div>
                <a
                    href="/products/after-motion/pricing"
                    class="px-4 py-2 bg-[#5c6bc0] hover:brightness-110 text-white font-semibold text-xs rounded-[4px] transition-all self-start sm:self-auto"
                >
                    Compare All Plans &rarr;
                </a>
            </div>

            {actionError.value && (
                <div class="p-3 rounded-[4px] bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400">
                    {actionError.value}
                </div>
            )}

            {/* Current Subscription Card */}
            <div class="bg-[#fbf8ff] dark:bg-[#0b0c11]/85 border border-[#c6c5d3] dark:border-[#1e2030] rounded-[6px] p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
                {isLoading.value ? (
                    <div class="space-y-2 w-full">
                        <div class="h-4 w-32 bg-neutral-200 dark:bg-white/10 rounded animate-pulse" />
                        <div class="h-7 w-64 bg-neutral-200 dark:bg-white/10 rounded animate-pulse" />
                        <div class="h-4 w-48 bg-neutral-100 dark:bg-white/5 rounded animate-pulse" />
                    </div>
                ) : (
                    <>
                        <div class="space-y-2">
                            <div class="flex items-center gap-2 flex-wrap">
                                <span class="text-[10px] font-['JetBrains_Mono',monospace] uppercase tracking-wider text-[#767683] dark:text-[#94a3b8]">
                                    Current Membership
                                </span>
                                <span
                                    class={`px-2 py-0.5 rounded-[3px] text-[10px] font-bold font-['JetBrains_Mono',monospace] ${
                                        isPro
                                            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30"
                                            : "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border border-zinc-500/20"
                                    }`}
                                >
                                    {isPro ? "PRO ACTIVE" : "FREE TIER"}
                                </span>
                            </div>
                            <h2 class="font-['Syne',sans-serif] text-xl sm:text-2xl font-bold text-[#1b1b21] dark:text-white">
                                {planDisplayName}
                            </h2>
                            <p class="text-xs text-[#454651] dark:text-[#94a3b8]">
                                {renewalLabel}
                                {userState.value?.email ? ` · Linked to ${userState.value.email}` : ""}
                            </p>
                        </div>

                        <div class="flex flex-wrap items-center gap-3 shrink-0">
                            {isPro ? (
                                <button
                                    type="button"
                                    disabled={busyAction.value === "portal"}
                                    onClick$={openBillingPortal}
                                    class="px-4 py-2.5 bg-[#1b1b21] dark:bg-white text-white dark:text-[#1b1b21] font-semibold text-xs rounded-[4px] hover:opacity-90 transition-all cursor-pointer disabled:opacity-50"
                                >
                                    {busyAction.value === "portal" ? "Opening Portal..." : "Manage Billing Portal →"}
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    disabled={busyAction.value !== null}
                                    onClick$={() => startCheckout("pri_01m52g5bsnbqhd579r55zp1ah5", "annual")}
                                    class="px-4 py-2.5 bg-[#1E60FE] hover:bg-[#1650E0] text-white font-semibold text-xs rounded-[4px] transition-all cursor-pointer shadow-sm disabled:opacity-50"
                                >
                                    {busyAction.value === "annual" ? "Starting Checkout..." : "Upgrade to After Motion Pro →"}
                                </button>
                            )}
                            <a
                                href="/products/after-motion"
                                class="px-4 py-2.5 border border-[#c6c5d3] dark:border-[#1e2030] text-[#1b1b21] dark:text-white font-semibold text-xs rounded-[4px] hover:bg-black/5 dark:hover:bg-white/5 transition-all"
                            >
                                Product Overview
                            </a>
                        </div>
                    </>
                )}
            </div>

            {/* Available Plans */}
            <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
                {/* Monthly */}
                <div class="bg-white dark:bg-[#0b0c11]/85 border border-[#c6c5d3] dark:border-[#1e2030] rounded-[6px] p-5 flex flex-col justify-between">
                    <div>
                        <div class="flex items-center justify-between mb-2">
                            <span class="font-['JetBrains_Mono',monospace] text-[10px] uppercase tracking-wider text-[#4352a5] dark:text-[#818cf8]">
                                Flexible Monthly
                            </span>
                            {isPro && normalizedPlan === "MONTHLY" && (
                                <span class="text-[9px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold">ACTIVE</span>
                            )}
                        </div>
                        <h3 class="font-['Syne',sans-serif] text-lg font-bold text-[#1b1b21] dark:text-white">Monthly Pro</h3>
                        <div class="flex items-baseline gap-1 mt-2 mb-4">
                            <span class="text-2xl font-bold text-[#1b1b21] dark:text-white">$4.99</span>
                            <span class="text-xs text-[#767683] dark:text-[#94a3b8]">/ month</span>
                        </div>
                        <p class="text-xs text-[#454651] dark:text-[#94a3b8] leading-relaxed">
                            All 4K 60 FPS exports, 3D shaders, Sound Visual 3D, and watermark-free rendering billed monthly.
                        </p>
                    </div>
                    <button
                        type="button"
                        disabled={busyAction.value !== null}
                        onClick$={() => startCheckout("pri_01m52g019ymcmtbzx3wtrs25yn", "monthly")}
                        class="mt-6 w-full py-2 px-3 border border-[#c6c5d3] dark:border-[#1e2030] hover:border-[#5c6bc0] text-[#1b1b21] dark:text-white text-xs font-semibold rounded-[4px] transition-all cursor-pointer"
                    >
                        {busyAction.value === "monthly" ? "Redirecting..." : "Choose Monthly"}
                    </button>
                </div>

                {/* Yearly */}
                <div class="bg-white dark:bg-[#0b0c11]/85 border-2 border-[#1E60FE] rounded-[6px] p-5 flex flex-col justify-between relative">
                    <div class="absolute -top-2.5 right-4 bg-[#1E60FE] text-white text-[9px] font-bold font-['JetBrains_Mono',monospace] uppercase px-2 py-0.5 rounded-[2px]">
                        Save 33%
                    </div>
                    <div>
                        <div class="flex items-center justify-between mb-2">
                            <span class="font-['JetBrains_Mono',monospace] text-[10px] uppercase tracking-wider text-[#1E60FE] dark:text-[#60A5FA]">
                                7-Day Free Trial
                            </span>
                            {isPro && normalizedPlan === "ANNUAL" && (
                                <span class="text-[9px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold">ACTIVE</span>
                            )}
                        </div>
                        <h3 class="font-['Syne',sans-serif] text-lg font-bold text-[#1b1b21] dark:text-white">Annual Pro</h3>
                        <div class="flex items-baseline gap-1 mt-2 mb-4">
                            <span class="text-2xl font-bold text-[#1b1b21] dark:text-white">$39.99</span>
                            <span class="text-xs text-[#767683] dark:text-[#94a3b8]">/ year ($3.33/mo)</span>
                        </div>
                        <p class="text-xs text-[#454651] dark:text-[#94a3b8] leading-relaxed">
                            Best recurring value plus early-bird priority access to After Motion Desktop Studio.
                        </p>
                    </div>
                    <button
                        type="button"
                        disabled={busyAction.value !== null}
                        onClick$={() => startCheckout("pri_01m52g5bsnbqhd579r55zp1ah5", "annual")}
                        class="mt-6 w-full py-2 px-3 bg-[#1E60FE] hover:bg-[#1650E0] text-white text-xs font-semibold rounded-[4px] transition-all cursor-pointer shadow-sm"
                    >
                        {busyAction.value === "annual" ? "Redirecting..." : "Choose Annual"}
                    </button>
                </div>

                {/* Lifetime */}
                <div class="bg-white dark:bg-[#14110b] border border-amber-500/40 rounded-[6px] p-5 flex flex-col justify-between">
                    <div>
                        <div class="flex items-center justify-between mb-2">
                            <span class="font-['JetBrains_Mono',monospace] text-[10px] uppercase tracking-wider text-amber-600 dark:text-amber-400">
                                One-Time Unlock
                            </span>
                            {isPro && normalizedPlan === "LIFETIME" && (
                                <span class="text-[9px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold">ACTIVE</span>
                            )}
                        </div>
                        <h3 class="font-['Syne',sans-serif] text-lg font-bold text-[#1b1b21] dark:text-white">Lifetime Pro</h3>
                        <div class="flex items-baseline gap-1 mt-2 mb-4">
                            <span class="text-2xl font-bold text-[#1b1b21] dark:text-white">$69.99</span>
                            <span class="text-xs text-[#767683] dark:text-[#94a3b8]">once</span>
                        </div>
                        <p class="text-xs text-[#454651] dark:text-[#94a3b8] leading-relaxed">
                            Pay once and own After Motion Pro permanently across future releases with zero recurring fees.
                        </p>
                    </div>
                    <button
                        type="button"
                        disabled={busyAction.value !== null}
                        onClick$={() => startCheckout("pri_01m6dez208tsxzzfxw0senw3ne", "lifetime")}
                        class="mt-6 w-full py-2 px-3 bg-amber-400 hover:bg-amber-300 text-black text-xs font-semibold rounded-[4px] transition-all cursor-pointer"
                    >
                        {busyAction.value === "lifetime" ? "Redirecting..." : "Unlock Lifetime"}
                    </button>
                </div>
            </div>
        </div>
    );
});

export const head: DocumentHead = {
    title: "Subscription & Plan — After Motion | ZenthraLabs",
    meta: [
        { name: "description", content: "Manage your After Motion Pro subscription, billing portal, and plan upgrades." },
    ],
};

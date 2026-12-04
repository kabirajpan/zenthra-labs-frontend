import { component$, useSignal, useVisibleTask$, $ } from "@builder.io/qwik";
import type { DocumentHead } from "@builder.io/qwik-city";
import { API_BASE } from "~/lib/api";

const PADDLE_CLIENT_TOKEN = "live_4b1250b546adb75871fb308f00e";
const PRICE_MONTHLY = "pri_01m52g019ymcmtbzx3wtrs25yn";
const PRICE_ANNUAL = "pri_01m52g5bsnbqhd579r55zp1ah5";
const PRICE_LIFETIME = "pri_01m6dez208tsxzzfxw0senw3ne";

type BillingPlan = "monthly" | "annual" | "lifetime";

interface AuthUserSummary {
    id?: string;
    email?: string | null;
    phoneNumber?: string | null;
    isPro?: boolean;
    proPlan?: string | null;
}

const getAuthTokenCookie = () => {
    if (typeof document === "undefined") return null;
    const value = `; ${document.cookie}`;
    const parts = value.split("; zenthra_auth_token=");
    if (parts.length === 2) return parts.pop()?.split(";").shift() || null;
    return null;
};

const getSuccessUrl = () => {
    if (typeof window === "undefined") {
        return "https://zenthralabs.dev/products/after-motion/pricing?checkout=success";
    }
    return `${window.location.origin}/products/after-motion/pricing?checkout=success`;
};

const resolveSelectedPriceId = (cycle: BillingPlan, overridePrice?: string) => {
    if (overridePrice) return overridePrice;
    return cycle === "lifetime"
        ? PRICE_LIFETIME
        : cycle === "annual"
            ? PRICE_ANNUAL
            : PRICE_MONTHLY;
};

export default component$(() => {
    const billingCycle = useSignal<BillingPlan>("annual");
    const activeTxn = useSignal<string | null>(null);
    const checkoutStatus = useSignal<string | null>(null);
    const checkoutError = useSignal<string | null>(null);
    const checkoutSuccess = useSignal(false);
    const isAndroidAppContext = useSignal(false);

    const authToken = useSignal<string | null>(null);
    const authUser = useSignal<AuthUserSummary | null>(null);
    const authChecked = useSignal(false);

    const showAccountPrompt = useSignal(false);
    const guestEmail = useSignal("");
    const guestEmailError = useSignal<string | null>(null);
    const pendingPriceId = useSignal<string | undefined>(undefined);
    const isStartingCheckout = useSignal(false);

    const launchOverlayWithTransactionOrItems = $((
        paddle: any,
        transactionId: string | null,
        priceId: string,
        customerEmail?: string | null,
    ) => {
        const successUrl = getSuccessUrl();
        try {
            if (transactionId) {
                paddle.Checkout.open({
                    transactionId,
                    ...(customerEmail ? { customer: { email: customerEmail } } : {}),
                    settings: {
                        displayMode: "overlay",
                        theme: "light",
                        successUrl,
                    },
                });
            } else {
                paddle.Checkout.open({
                    items: [{ priceId, quantity: 1 }],
                    ...(customerEmail ? { customer: { email: customerEmail } } : {}),
                    settings: {
                        displayMode: "overlay",
                        theme: "light",
                        successUrl,
                    },
                });
            }
        } catch (err: any) {
            checkoutStatus.value = null;
            checkoutError.value = err?.message || "Could not open payment overlay. Please try again.";
        }
    });

    const startServerCheckout = $(async (priceId: string, customerEmail?: string | null) => {
        if (typeof window === "undefined") return;
        const paddle = (window as any).Paddle;
        if (!paddle) {
            checkoutError.value = "Payment system is still loading. Please try again in a second.";
            return;
        }

        checkoutError.value = null;
        checkoutStatus.value = "Preparing secure checkout...";
        isStartingCheckout.value = true;

        let transactionId: string | null = null;
        try {
            const headers: Record<string, string> = { "Content-Type": "application/json" };
            if (authToken.value) {
                headers["Authorization"] = `Bearer ${authToken.value}`;
            }
            const res = await fetch(`${API_BASE}/api/billing/web-checkout`, {
                method: "POST",
                headers,
                body: JSON.stringify({
                    productId: priceId,
                    email: customerEmail || authUser.value?.email || undefined,
                    returnUrl: getSuccessUrl(),
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.transactionId) {
                transactionId = data.transactionId;
            } else if (!res.ok && data.error) {
                checkoutError.value = data.error;
                checkoutStatus.value = null;
                isStartingCheckout.value = false;
                return;
            }
        } catch {
            // Fall back to direct Paddle price checkout if backend transaction creation is unreachable
        }

        isStartingCheckout.value = false;
        showAccountPrompt.value = false;
        await launchOverlayWithTransactionOrItems(
            paddle,
            transactionId,
            priceId,
            customerEmail || authUser.value?.email || null,
        );
    });

    const openCheckout = $(async (priceId?: string) => {
        if (typeof window === "undefined") return;
        checkoutError.value = null;
        checkoutSuccess.value = false;
        const targetPrice = resolveSelectedPriceId(billingCycle.value, priceId);

        if (activeTxn.value && !priceId) {
            const paddle = (window as any).Paddle;
            if (paddle) {
                checkoutStatus.value = "Opening secure checkout...";
                await launchOverlayWithTransactionOrItems(paddle, activeTxn.value, targetPrice, authUser.value?.email || null);
                return;
            }
        }

        // If user is logged into ZenthraLabs, start checkout directly linked to their account
        if (authUser.value?.id) {
            await startServerCheckout(targetPrice, authUser.value.email || null);
            return;
        }

        // Guest on website: ask to sign in OR enter account email so their Pro unlocks cleanly
        pendingPriceId.value = targetPrice;
        guestEmailError.value = null;
        showAccountPrompt.value = true;
    });

    const handleGuestContinue = $(async () => {
        const cleanEmail = guestEmail.value.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            guestEmailError.value = "Enter a valid email address so Pro unlocks on your account.";
            return;
        }
        guestEmailError.value = null;
        await startServerCheckout(resolveSelectedPriceId(billingCycle.value, pendingPriceId.value), cleanEmail);
    });

    // Load auth session + Paddle.js cleanly
    useVisibleTask$(async ({ cleanup }) => {
        const urlParams = new URLSearchParams(window.location.search);
        const ptxn = urlParams.get("_ptxn") || urlParams.get("txn") || urlParams.get("transactionId");
        const plan = (urlParams.get("plan") || urlParams.get("cycle") || urlParams.get("billing") || "").toLowerCase();

        if (plan === "lifetime" || plan === "life") {
            billingCycle.value = "lifetime";
        } else if (plan === "annual" || plan === "yearly" || plan === "year") {
            billingCycle.value = "annual";
        } else if (plan === "monthly" || plan === "month") {
            billingCycle.value = "monthly";
        }

        const isAndroidUa = /Android/i.test(navigator.userAgent);
        isAndroidAppContext.value = Boolean(ptxn && isAndroidUa);

        if (urlParams.get("checkout") === "success") {
            checkoutSuccess.value = true;
            if (isAndroidUa) {
                setTimeout(() => {
                    window.location.href = "aftermotion://billing/success";
                }, 800);
            }
        }

        const token = getAuthTokenCookie();
        if (token) {
            authToken.value = token;
            try {
                const res = await fetch(`${API_BASE}/api/auth/me`, {
                    headers: { Authorization: `Bearer ${token}` },
                });
                if (res.ok) {
                    const data = await res.json();
                    if (data.user) {
                        authUser.value = {
                            id: data.user.id,
                            email: data.user.email || null,
                            phoneNumber: data.user.phoneNumber || null,
                            isPro: Boolean(data.user.isPro),
                            proPlan: data.user.proPlan || null,
                        };
                    }
                }
            } catch {
                // Guest fallback if token verify fails
            }
        }
        authChecked.value = true;

        let statusTimeout: any = null;
        if (ptxn && !checkoutSuccess.value) {
            activeTxn.value = ptxn;
            checkoutStatus.value = "Preparing your secure checkout...";
            statusTimeout = setTimeout(() => {
                checkoutStatus.value = null;
            }, 4000);
        }

        const initPaddle = () => {
            const paddle = (window as any).Paddle;
            if (!paddle) return;
            try {
                paddle.Initialize({
                    token: PADDLE_CLIENT_TOKEN,
                    eventCallback: function(data: any) {
                        if (data.name === "checkout.loaded" || data.name === "checkout.closed") {
                            checkoutStatus.value = null;
                        }
                        if (data.name === "checkout.error") {
                            checkoutStatus.value = null;
                            const detail =
                                data.error?.detail ||
                                data.error?.message ||
                                data.detail ||
                                "Checkout could not initialize on this URL. Please open https://zenthralabs.dev/products/after-motion/pricing or check out in the After Motion app.";
                            const code = data.error?.code ? ` (${data.error.code})` : "";
                            checkoutError.value = `${detail}${code}`;
                        }
                        if (data.name === "checkout.completed") {
                            checkoutStatus.value = null;
                            checkoutError.value = null;
                            checkoutSuccess.value = true;
                            if (data.data?.customer?.email && !guestEmail.value) {
                                guestEmail.value = data.data.customer.email;
                            }
                            if (ptxn && isAndroidUa) {
                                setTimeout(() => {
                                    window.location.href = "aftermotion://billing/success";
                                }, 800);
                            }
                        }
                    },
                });

                if (ptxn && !checkoutSuccess.value) {
                    setTimeout(() => {
                        paddle.Checkout.open({
                            transactionId: ptxn,
                            settings: {
                                displayMode: "overlay",
                                theme: "light",
                                successUrl: getSuccessUrl(),
                            },
                        });
                        checkoutStatus.value = null;
                    }, 400);
                }
            } catch (err: any) {
                checkoutStatus.value = null;
                checkoutError.value = err?.message || "Failed to initialize checkout.";
            }
        };

        if ((window as any).Paddle) {
            initPaddle();
        } else {
            const script = document.createElement("script");
            script.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
            script.async = true;
            script.onload = () => initPaddle();
            script.onerror = () => {
                checkoutStatus.value = null;
                checkoutError.value = "Could not load Paddle checkout script. Disable ad-blockers or check your connection.";
            };
            document.head.appendChild(script);
        }

        cleanup(() => {
            if (statusTimeout) clearTimeout(statusTimeout);
        });
    });

    const proPriceText =
        billingCycle.value === "lifetime"
            ? "$69.99"
            : billingCycle.value === "annual"
                ? "$39.99"
                : "$4.99";

    const proPeriodText =
        billingCycle.value === "lifetime"
            ? "one-time · never expires"
            : billingCycle.value === "annual"
                ? "/ year ($3.33/mo)"
                : "/ month";

    const proButtonText = isStartingCheckout.value
        ? "Opening Checkout..."
        : billingCycle.value === "lifetime"
            ? "Unlock Lifetime · $69.99"
            : billingCycle.value === "annual"
                ? "Start Yearly · $39.99/yr"
                : "Start Monthly · $4.99/mo";

    const signInReturnUrl = `/auth/signin?redirect=${encodeURIComponent(`/products/after-motion/pricing?plan=${billingCycle.value}`)}`;
    const accountLabel = authUser.value?.email || authUser.value?.phoneNumber || null;

    return (
        <div class="relative bg-transparent text-[#1b1b21] dark:text-[#e2e8f0] min-h-screen overflow-x-hidden">
            {/* Header with Home Page Grid Mesh */}
            <section class="relative border-b border-[#c6c5d3] dark:border-[#1e2230]">
                <div class="absolute inset-0 z-0 pointer-events-none">
                    <div class="hero-grid-mesh" />
                    <div class="hero-grid-fade" />
                </div>

                <div class="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 md:px-12 py-8 sm:py-12">
                    <nav class="flex items-center gap-2 mb-5 text-xs font-['JetBrains_Mono',monospace] text-[#767683]" aria-label="Breadcrumb">
                        <a href="/products" class="hover:text-[#1E60FE] transition-colors">Products</a>
                        <span>/</span>
                        <a href="/products/after-motion" class="hover:text-[#1E60FE] transition-colors">After Motion</a>
                        <span>/</span>
                        <span class="text-[#1b1b21] font-medium">Pricing</span>
                    </nav>

                    {/* Success Banner for Completed Web or App Checkouts */}
                    {checkoutSuccess.value && (
                        <div class="mb-6 bg-white border border-emerald-500/50 border-l-4 border-l-emerald-600 rounded-[4px] p-4 sm:p-5 shadow-xs">
                            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div>
                                    <div class="text-xs font-['JetBrains_Mono',monospace] text-emerald-700 font-bold uppercase tracking-wider">
                                        Payment Complete · Pro Unlocked
                                    </div>
                                    <p class="text-sm font-semibold text-[#1b1b21] mt-1">
                                        After Motion Pro is activated{accountLabel || guestEmail.value ? ` for ${accountLabel || guestEmail.value}` : ""}.
                                    </p>
                                    <p class="text-xs text-[#454651] mt-0.5">
                                        {authUser.value?.id
                                            ? "Your membership is linked to your ZenthraLabs account."
                                            : "Sign in to After Motion or ZenthraLabs using your checkout email to unlock Pro on all devices."}
                                    </p>
                                </div>
                                <div class="flex flex-wrap gap-2.5 shrink-0">
                                    {isAndroidAppContext.value && (
                                        <a
                                            href="aftermotion://billing/success"
                                            class="px-4 py-2 bg-[#1E60FE] hover:bg-[#1650E0] text-white font-medium text-xs rounded-[4px] transition-colors"
                                        >
                                            Open After Motion App
                                        </a>
                                    )}
                                    <a
                                        href={authUser.value?.id ? "/dashboard/plan" : signInReturnUrl}
                                        class="px-4 py-2 bg-[#1b1b21] hover:opacity-90 text-white font-medium text-xs rounded-[4px] transition-opacity"
                                    >
                                        {authUser.value?.id ? "Manage Subscription →" : "Sign In to Account →"}
                                    </a>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Active Mobile Transaction Notice */}
                    {activeTxn.value && !checkoutSuccess.value && (
                        <div class="mb-6 pl-4 py-2.5 border-l-2 border-[#1E60FE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <div class="text-xs font-['JetBrains_Mono',monospace] text-[#1E60FE] font-bold uppercase tracking-wider">
                                    App Checkout Ready
                                </div>
                                <p class="text-xs sm:text-sm text-[#454651] mt-0.5">
                                    Complete payment below to unlock After Motion Pro immediately.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick$={() => openCheckout()}
                                class="px-4 py-2 bg-[#1E60FE] hover:bg-[#1650E0] text-white font-medium text-xs rounded-[4px] transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
                            >
                                Open Payment &rarr;
                            </button>
                        </div>
                    )}

                    {/* Actionable Error Banner */}
                    {checkoutError.value && (
                        <div class="mb-6 bg-rose-50 border border-rose-200 border-l-4 border-l-rose-600 rounded-[4px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <div class="text-xs font-['JetBrains_Mono',monospace] text-rose-700 font-bold uppercase tracking-wider">
                                    Checkout Notice
                                </div>
                                <p class="text-xs sm:text-sm text-rose-900 mt-0.5">
                                    {checkoutError.value}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick$={() => { checkoutError.value = null; }}
                                class="text-xs font-medium text-rose-700 hover:text-rose-900 underline self-start sm:self-auto cursor-pointer"
                            >
                                Dismiss
                            </button>
                        </div>
                    )}

                    {checkoutStatus.value && (
                        <div class="mb-4 text-xs font-['JetBrains_Mono',monospace] text-[#1E60FE]">
                            {checkoutStatus.value}
                        </div>
                    )}

                    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-5">
                        <div>
                            <p class="text-xs font-['JetBrains_Mono',monospace] uppercase tracking-wider text-[#1E60FE] font-semibold mb-1.5">
                                After Motion Pro
                            </p>
                            <h1 class="font-['Syne',sans-serif] text-2xl sm:text-4xl font-bold text-[#1b1b21] tracking-tight">
                                Simple pricing
                            </h1>
                            <p class="text-sm text-[#454651] mt-1.5 max-w-md">
                                4K 60 FPS exports, Pro GPU shaders, Sound Visual 3D, and zero watermarks.
                            </p>
                        </div>

                        {/* Home-Style 4px Segmented Control */}
                        <div class="grid grid-cols-3 w-full sm:w-auto sm:min-w-[290px] bg-white border border-[#c6c5d3] p-1 rounded-[4px] gap-1 shrink-0 shadow-xs">
                            <button
                                type="button"
                                onClick$={() => {
                                    billingCycle.value = "monthly";
                                    activeTxn.value = null;
                                    checkoutStatus.value = null;
                                    checkoutError.value = null;
                                    showAccountPrompt.value = false;
                                }}
                                class={`py-1.5 px-2.5 text-xs font-semibold rounded-[2px] transition-all cursor-pointer ${
                                    billingCycle.value === "monthly"
                                        ? "bg-[#1b1b21] text-white"
                                        : "text-[#454651] hover:text-[#1b1b21]"
                                }`}
                            >
                                Monthly
                            </button>
                            <button
                                type="button"
                                onClick$={() => {
                                    billingCycle.value = "annual";
                                    activeTxn.value = null;
                                    checkoutStatus.value = null;
                                    checkoutError.value = null;
                                    showAccountPrompt.value = false;
                                }}
                                class={`py-1.5 px-2.5 text-xs font-semibold rounded-[2px] transition-all flex items-center justify-center gap-1 cursor-pointer ${
                                    billingCycle.value === "annual"
                                        ? "bg-[#1b1b21] text-white"
                                        : "text-[#454651] hover:text-[#1b1b21]"
                                }`}
                            >
                                <span>Yearly</span>
                                <span class="text-[10px] text-[#1E60FE] font-bold">-33%</span>
                            </button>
                            <button
                                type="button"
                                onClick$={() => {
                                    billingCycle.value = "lifetime";
                                    activeTxn.value = null;
                                    checkoutStatus.value = null;
                                    checkoutError.value = null;
                                    showAccountPrompt.value = false;
                                }}
                                class={`py-1.5 px-2.5 text-xs font-semibold rounded-[2px] transition-all cursor-pointer ${
                                    billingCycle.value === "lifetime"
                                        ? "bg-[#1E60FE] text-white"
                                        : "text-[#454651] hover:text-[#1b1b21]"
                                }`}
                            >
                                Lifetime
                            </button>
                        </div>
                    </div>

                    {/* Account Link Bar */}
                    {authChecked.value && (
                        <div class="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#454651] font-['JetBrains_Mono',monospace]">
                            {authUser.value?.id ? (
                                <div class="flex flex-wrap items-center gap-2">
                                    <span class="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                                    <span>
                                        Signed in as <strong class="text-[#1b1b21]">{accountLabel || "Account"}</strong>
                                    </span>
                                    {authUser.value.isPro && (
                                        <span class="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-[4px] text-[10px] font-bold">
                                            PRO ACTIVE ({authUser.value.proPlan || "PRO"})
                                        </span>
                                    )}
                                </div>
                            ) : (
                                <span>Buying directly on web? Your license links to your After Motion email.</span>
                            )}
                            <a
                                href={authUser.value?.id ? "/dashboard/plan" : signInReturnUrl}
                                class="text-[#1E60FE] hover:underline font-medium"
                            >
                                {authUser.value?.id ? "Manage billing →" : "Sign in to link account →"}
                            </a>
                        </div>
                    )}
                </div>
            </section>

            {/* Open White Plan Comparison */}
            <section class="bg-white/80 dark:bg-[#07080d]/60">
                <div class="max-w-7xl mx-auto px-4 sm:px-6 md:px-12 py-10 sm:py-12">
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-12">
                        {/* Pro Tier (First on Mobile) */}
                        <div class="md:order-2 pb-7 md:pb-0 border-b md:border-b-0 md:border-l border-[#c6c5d3] md:pl-12 flex flex-col justify-between">
                            <div>
                                <div class="flex items-center justify-between mb-2">
                                    <h2 class="font-['Syne',sans-serif] text-lg font-bold text-[#1b1b21]">Pro</h2>
                                    <span class="text-xs font-['JetBrains_Mono',monospace] font-semibold text-[#1E60FE]">
                                        {billingCycle.value === "lifetime" ? "Pay Once · Forever" : "Recommended"}
                                    </span>
                                </div>

                                <div class="flex items-baseline gap-1.5 mb-3">
                                    <span class="font-['Syne',sans-serif] text-3xl sm:text-4xl font-bold text-[#1b1b21]">{proPriceText}</span>
                                    <span class="text-xs text-[#767683]">{proPeriodText}</span>
                                </div>

                                <p class="text-xs sm:text-sm text-[#454651] mb-5">
                                    Full studio shaders, 3D visualizers, and watermark-free 4K export.
                                </p>

                                <ul class="space-y-2.5 text-xs sm:text-sm text-[#454651]">
                                    <li class="flex items-center gap-2.5">
                                        <svg class="w-4 h-4 text-[#1E60FE] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
                                        <span><strong class="text-[#1b1b21]">Watermark-free</strong> 60 FPS &amp; 4K export</span>
                                    </li>
                                    <li class="flex items-center gap-2.5">
                                        <svg class="w-4 h-4 text-[#1E60FE] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
                                        <span>Pro shaders, Sound Visual 3D &amp; LUTs</span>
                                    </li>
                                    <li class="flex items-center gap-2.5">
                                        <svg class="w-4 h-4 text-[#1E60FE] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
                                        <span>{billingCycle.value === "lifetime" ? "Own Pro forever · Never expires" : "7-day Yearly trial · Cancel anytime"}</span>
                                    </li>
                                </ul>
                            </div>

                            <div class="pt-6 space-y-3">
                                {!showAccountPrompt.value ? (
                                    <button
                                        type="button"
                                        disabled={isStartingCheckout.value}
                                        onClick$={() => openCheckout()}
                                        class="w-full py-2.5 px-4 text-center rounded-[4px] text-xs sm:text-sm font-medium transition-all cursor-pointer bg-[#1E60FE] hover:bg-[#1650E0] text-white shadow-sm disabled:opacity-60"
                                    >
                                        {proButtonText}
                                    </button>
                                ) : (
                                    <div class="bg-[#fbf8ff] border border-[#c6c5d3] rounded-[4px] p-4 space-y-3">
                                        <div class="flex items-center justify-between gap-2">
                                            <span class="text-xs font-bold text-[#1b1b21]">
                                                Link your After Motion account
                                            </span>
                                            <button
                                                type="button"
                                                onClick$={() => { showAccountPrompt.value = false; }}
                                                class="text-xs text-[#767683] hover:text-[#1b1b21] cursor-pointer"
                                            >
                                                Cancel
                                            </button>
                                        </div>

                                        <a
                                            href={signInReturnUrl}
                                            class="block w-full py-2 px-3 text-center rounded-[4px] bg-[#1E60FE] hover:bg-[#1650E0] text-white text-xs font-semibold transition-colors"
                                        >
                                            Sign in with ZenthraLabs / Google &rarr;
                                        </a>

                                        <div class="flex items-center gap-2 text-[10px] text-[#767683] font-['JetBrains_Mono',monospace]">
                                            <span class="h-px flex-1 bg-[#c6c5d3]" />
                                            <span>OR GUEST EMAIL</span>
                                            <span class="h-px flex-1 bg-[#c6c5d3]" />
                                        </div>

                                        <div class="flex flex-col sm:flex-row gap-2">
                                            <input
                                                type="email"
                                                value={guestEmail.value}
                                                onInput$={(_, el) => {
                                                    guestEmail.value = el.value;
                                                    guestEmailError.value = null;
                                                }}
                                                placeholder="you@example.com"
                                                class="flex-1 px-3 py-2 text-xs bg-white border border-[#c6c5d3] rounded-[4px] text-[#1b1b21] focus:outline-none focus:border-[#1E60FE]"
                                            />
                                            <button
                                                type="button"
                                                disabled={isStartingCheckout.value}
                                                onClick$={handleGuestContinue}
                                                class="px-3.5 py-2 bg-[#1b1b21] hover:opacity-90 text-white text-xs font-semibold rounded-[4px] transition-opacity cursor-pointer shrink-0 disabled:opacity-60"
                                            >
                                                {isStartingCheckout.value ? "Loading..." : "Continue →"}
                                            </button>
                                        </div>
                                        {guestEmailError.value && (
                                            <p class="text-[11px] text-rose-600">{guestEmailError.value}</p>
                                        )}
                                    </div>
                                )}
                                <p class="text-[11px] text-[#767683]">
                                    Cards, UPI, GPay, Apple Pay &amp; PayPal via Paddle
                                </p>
                            </div>
                        </div>

                        {/* Starter Tier */}
                        <div class="md:order-1 flex flex-col justify-between">
                            <div>
                                <div class="flex items-center justify-between mb-2">
                                    <h2 class="font-['Syne',sans-serif] text-lg font-bold text-[#1b1b21]">Starter</h2>
                                    <span class="text-xs font-['JetBrains_Mono',monospace] text-[#767683]">Free</span>
                                </div>

                                <div class="flex items-baseline gap-1.5 mb-3">
                                    <span class="font-['Syne',sans-serif] text-3xl sm:text-4xl font-bold text-[#1b1b21]">$0</span>
                                    <span class="text-xs text-[#767683]">/ forever</span>
                                </div>

                                <p class="text-xs sm:text-sm text-[#454651] mb-5">
                                    Essential mobile editing and local offline rendering.
                                </p>

                                <ul class="space-y-2.5 text-xs sm:text-sm text-[#454651]">
                                    <li class="flex items-center gap-2.5">
                                        <svg class="w-4 h-4 text-emerald-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
                                        <span>Multi-track timeline editing</span>
                                    </li>
                                    <li class="flex items-center gap-2.5">
                                        <svg class="w-4 h-4 text-emerald-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
                                        <span>Standard transitions &amp; filters</span>
                                    </li>
                                    <li class="flex items-center gap-2.5">
                                        <svg class="w-4 h-4 text-emerald-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
                                        <span>Offline on-device rendering</span>
                                    </li>
                                </ul>
                            </div>

                            <div class="pt-6">
                                <a
                                    href="https://play.google.com/store/apps/details?id=com.aftermotion.app"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    class="block w-full py-2.5 px-4 text-center rounded-[4px] bg-white border border-[#c6c5d3] hover:border-[#1E60FE] text-[#1b1b21] hover:text-[#1E60FE] text-xs sm:text-sm font-medium transition-colors"
                                >
                                    Download Free App
                                </a>
                            </div>
                        </div>
                    </div>

                    <div class="mt-10 pt-5 border-t border-[#c6c5d3] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#767683]">
                        <span>
                            Processed securely by <strong class="text-[#1b1b21]">Paddle</strong>. Applicable taxes calculated at checkout.
                        </span>
                        <div class="flex items-center gap-4 font-['JetBrains_Mono',monospace] text-[11px]">
                            <a href="/legal/terms" class="hover:text-[#1E60FE] underline">Terms</a>
                            <a href="/legal/privacy" class="hover:text-[#1E60FE] underline">Privacy</a>
                            <a href="/legal/refund" class="hover:text-[#1E60FE] underline">Refunds</a>
                        </div>
                    </div>
                </div>
            </section>
        </div>
    );
});

export const head: DocumentHead = {
    title: "Pricing — After Motion Pro | ZenthraLabs",
    meta: [
        { name: "description", content: "After Motion Pro pricing plans: Monthly, Annual subscriptions, and Lifetime access for After Motion on-device motion graphics and video editing." },
    ],
};

import { component$, useSignal, useVisibleTask$, $ } from "@builder.io/qwik";
import type { DocumentHead } from "@builder.io/qwik-city";

const PADDLE_CLIENT_TOKEN = "live_4b1250b546adb75871fb308f00e";
const PRICE_MONTHLY = "pri_01m52g019ymcmtbzx3wtrs25yn";
const PRICE_ANNUAL = "pri_01m52g5bsnbqhd579r55zp1ah5";
const PRICE_LIFETIME = "pri_01m6dez208tsxzzfxw0senw3ne";

type BillingPlan = "monthly" | "annual" | "lifetime";

export default component$(() => {
    const billingCycle = useSignal<BillingPlan>("annual");
    const activeTxn = useSignal<string | null>(null);
    const checkoutStatus = useSignal<string | null>(null);

    const openCheckout = $((priceId?: string) => {
        if (typeof window === "undefined") return;
        const paddle = (window as any).Paddle;
        if (!paddle) {
            checkoutStatus.value = "Initializing secure checkout...";
            setTimeout(() => { checkoutStatus.value = null; }, 2500);
            return;
        }

        const targetPrice =
            priceId ||
            (billingCycle.value === "lifetime"
                ? PRICE_LIFETIME
                : billingCycle.value === "annual"
                    ? PRICE_ANNUAL
                    : PRICE_MONTHLY);
        checkoutStatus.value = "Opening secure checkout...";
        setTimeout(() => { checkoutStatus.value = null; }, 3000);

        paddle.Checkout.open({
            items: [
                {
                    priceId: targetPrice,
                    quantity: 1
                }
            ],
            settings: {
                displayMode: "overlay",
                theme: "light",
                successUrl: "https://zenthralabs.dev/products/after-motion/pricing?checkout=success"
            }
        });
    });

    // Initialize Paddle.js and auto-open if _ptxn is present
    useVisibleTask$(({ cleanup }) => {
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

        if (urlParams.get("checkout") === "success") {
            window.location.href = "aftermotion://billing/success";
            return;
        }

        let statusTimeout: any = null;
        if (ptxn) {
            activeTxn.value = ptxn;
            checkoutStatus.value = "Preparing your secure checkout...";
            statusTimeout = setTimeout(() => {
                checkoutStatus.value = null;
            }, 3000);
        }

        const initPaddle = () => {
            const paddle = (window as any).Paddle;
            if (paddle) {
                try {
                    paddle.Initialize({
                        token: PADDLE_CLIENT_TOKEN,
                        eventCallback: function(data: any) {
                            if (data.name === "checkout.loaded" || data.name === "checkout.closed") {
                                checkoutStatus.value = null;
                            }
                            if (data.name === "checkout.completed") {
                                window.location.href = "aftermotion://billing/success";
                            }
                        }
                    });

                    if (ptxn) {
                        setTimeout(() => {
                            paddle.Checkout.open({
                                transactionId: ptxn,
                                settings: {
                                    displayMode: "overlay",
                                    theme: "light",
                                    successUrl: "https://zenthralabs.dev/products/after-motion/pricing?checkout=success"
                                }
                            });
                            checkoutStatus.value = null;
                        }, 500);
                    }
                } catch (err) {
                    console.error("Failed to initialize Paddle:", err);
                    checkoutStatus.value = null;
                }
            }
        };

        if ((window as any).Paddle) {
            initPaddle();
        } else {
            const script = document.createElement("script");
            script.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
            script.async = true;
            script.onload = () => {
                initPaddle();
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

    const proButtonText =
        billingCycle.value === "lifetime"
            ? "Unlock Lifetime · $69.99"
            : billingCycle.value === "annual"
                ? "Start Yearly · $39.99/yr"
                : "Start Monthly · $4.99/mo";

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

                    {activeTxn.value && (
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

                            <div class="pt-6">
                                <button
                                    type="button"
                                    onClick$={() => openCheckout()}
                                    class="w-full py-2.5 px-4 text-center rounded-[4px] text-xs sm:text-sm font-medium transition-all cursor-pointer bg-[#1E60FE] hover:bg-[#1650E0] text-white shadow-sm"
                                >
                                    {proButtonText}
                                </button>
                                <p class="text-[11px] text-[#767683] mt-2">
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

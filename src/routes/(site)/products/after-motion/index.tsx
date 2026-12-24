import { component$, useSignal } from "@builder.io/qwik";
import type { DocumentHead } from "@builder.io/qwik-city";
import { AFTER_MOTION_V3_BETA_APK_URL } from "~/lib/api";

const SCREENSHOTS = [
    { src: "/assets/screenshots/after-motion/android-medium-1.png", title: "Timeline" },
    { src: "/assets/screenshots/after-motion/android-medium-2.png", title: "Curves" },
    { src: "/assets/screenshots/after-motion/android-medium-4.png", title: "Shaders" },
    { src: "/assets/screenshots/after-motion/android-medium-6.png", title: "Vectors" },
    { src: "/assets/screenshots/after-motion/android-medium-7.png", title: "Gradients" },
    { src: "/assets/screenshots/after-motion/android-medium-8.png", title: "Nulls" },
];

const FEATURES = [
    { title: "60 FPS GPU Engine", sub: "Rust & OpenGL ES compositor" },
    { title: "Bezier Keyframes", sub: "Velocity graphs & layer nulls" },
    { title: "Shaders & Sound 3D", sub: "Effects & LUT color grading" },
    { title: "100% On-Device", sub: "Offline, zero cloud telemetry" },
];

export default component$(() => {
    const showAppStoreNotice = useSignal(false);

    return (
        <div class="relative bg-transparent text-[#1b1b21] dark:text-[#e2e8f0] min-h-screen overflow-x-hidden">
            {showAppStoreNotice.value && (
                <div class="fixed bottom-5 left-1/2 -translate-x-1/2 md:left-auto md:right-6 md:translate-x-0 z-50 bg-[#1b1b21] text-white text-xs px-4 py-2.5 rounded-[4px] shadow-xl flex items-center gap-2 max-w-[90vw] justify-center border border-[#c6c5d3]/20">
                    <span class="w-2 h-2 rounded-full bg-[#1E60FE] shrink-0" />
                    <span>iOS version coming soon.</span>
                </div>
            )}

            {/* Hero with Home Page Grid Mesh */}
            <section class="relative border-b border-[#c6c5d3] dark:border-[#1e2230]">
                <div class="absolute inset-0 z-0 pointer-events-none">
                    <div class="hero-grid-mesh" />
                    <div class="hero-grid-fade" />
                </div>

                <div class="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 md:px-12 py-10 sm:py-14 md:py-16">
                    <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
                        {/* Left Minimal App Info */}
                        <div class="lg:col-span-5 space-y-5">
                            <div class="flex items-center gap-3.5">
                                <img
                                    src="/assets/screenshots/after-motion/logos/full.png"
                                    alt="After Motion"
                                    width={60}
                                    height={60}
                                    class="w-14 h-14 sm:w-[60px] sm:h-[60px] object-contain rounded-[4px] border border-[#c6c5d3] bg-white shrink-0 shadow-sm"
                                />
                                <div>
                                    <h1 class="font-['Syne',sans-serif] text-2xl sm:text-3xl md:text-4xl font-bold text-[#1b1b21] dark:text-white tracking-tight">
                                        After Motion
                                    </h1>
                                    <p class="text-xs font-['JetBrains_Mono',monospace] font-medium text-[#1E60FE]">
                                        Motion &amp; Video Editor
                                    </p>
                                </div>
                            </div>

                            <p class="text-sm sm:text-base text-[#454651] dark:text-[#94a3b8] leading-relaxed">
                                60 FPS multi-track editing, GPU shaders, and bezier curves — natively on Android.
                            </p>

                            {/* Horizontal Side-by-Side CTAs */}
                            <div class="grid grid-cols-2 gap-2.5 sm:gap-3">
                                <a
                                    href="https://play.google.com/store/apps/details?id=com.aftermotion.app"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    class="flex items-center justify-center py-2.5 px-4 bg-[#1E60FE] hover:bg-[#1650E0] text-white font-medium rounded-[4px] text-xs sm:text-sm transition-all shadow-sm"
                                >
                                    Google Play
                                </a>
                                <a
                                    href="/products/after-motion/pricing"
                                    class="flex items-center justify-center py-2.5 px-4 bg-white dark:bg-[#0e1017] border border-[#c6c5d3] dark:border-[#1e2230] hover:border-[#1E60FE] text-[#1b1b21] dark:text-white hover:text-[#1E60FE] font-medium rounded-[4px] text-xs sm:text-sm transition-all shadow-sm"
                                >
                                    Pro Pricing
                                </a>
                            </div>

                            {/* After Motion v3 Beta Testing APK */}
                            <div class="rounded-[6px] border border-[#1E60FE]/40 bg-[#1E60FE]/5 dark:bg-[#1E60FE]/10 p-3.5 space-y-2.5">
                                <div class="flex items-center justify-between gap-2">
                                    <span class="font-['Syne',sans-serif] text-xs sm:text-sm font-bold text-[#1b1b21] dark:text-white">
                                        After Motion v3.0.0-beta
                                    </span>
                                    <span class="text-[10px] font-['JetBrains_Mono',monospace] uppercase tracking-wider px-2 py-0.5 rounded-[4px] bg-[#1E60FE]/15 text-[#1E60FE] dark:text-[#60a5fa] font-semibold">
                                        Testing APK
                                    </span>
                                </div>
                                <p class="text-xs text-[#454651] dark:text-[#94a3b8] leading-relaxed">
                                    Early Rust-engine beta for Android (arm64-v8a). Installs separately alongside Play Store v2.
                                </p>
                                <a
                                    href={AFTER_MOTION_V3_BETA_APK_URL}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    class="flex items-center justify-center w-full py-2 px-4 bg-[#12131a] hover:bg-[#1b1c26] dark:bg-white dark:hover:bg-[#e2e8f0] text-white dark:text-[#0b0d14] font-semibold rounded-[4px] text-xs sm:text-sm transition-all shadow-sm"
                                >
                                    Download v3 Beta APK &rarr;
                                </a>
                            </div>

                            {/* Compact Meta Links */}
                            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-['JetBrains_Mono',monospace] text-[#767683]">
                                <a href="/products/after-motion/blog" class="text-[#1E60FE] hover:underline font-medium">
                                    Blog &rarr;
                                </a>
                                <button
                                    type="button"
                                    onClick$={() => {
                                        showAppStoreNotice.value = true;
                                        setTimeout(() => {
                                            showAppStoreNotice.value = false;
                                        }, 3000);
                                    }}
                                    class="hover:text-[#1b1b21] transition-colors cursor-pointer"
                                >
                                    iOS (Soon)
                                </button>
                                <span>Desktop Late 2026</span>
                            </div>
                        </div>

                        {/* Right Horizontal Screenshot Strip */}
                        <div class="lg:col-span-7">
                            <div class="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 -mx-4 px-4 sm:mx-0 sm:px-0">
                                {SCREENSHOTS.map((shot, i) => (
                                    <div
                                        key={shot.title}
                                        class="w-[148px] sm:w-[172px] shrink-0 snap-start aspect-[1202/1903] rounded-[4px] overflow-hidden border border-[#c6c5d3] dark:border-[#1e2230] bg-[#07080d] shadow-sm"
                                    >
                                        <img
                                            src={shot.src}
                                            alt={shot.title}
                                            class="w-full h-full object-cover select-none"
                                            loading={i < 3 ? "eager" : "lazy"}
                                        />
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Open 2x2 / 4-col Capabilities Lineup matching Home Philosophy band */}
            <section class="bg-white/80 dark:bg-[#07080d]/60">
                <div class="max-w-7xl mx-auto px-4 sm:px-6 md:px-12 py-10 sm:py-12 grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-6">
                    {FEATURES.map((f) => (
                        <div key={f.title}>
                            <div class="font-['Syne',sans-serif] text-sm sm:text-base font-bold text-[#1b1b21] dark:text-white">
                                {f.title}
                            </div>
                            <div class="text-xs text-[#454651] dark:text-[#94a3b8] mt-1">
                                {f.sub}
                            </div>
                        </div>
                    ))}
                </div>
            </section>
        </div>
    );
});

export const head: DocumentHead = {
    title: "After Motion — Motion & Video Editor | ZenthraLabs",
    meta: [
        { name: "description", content: "After Motion is a native 60 FPS motion graphics & video editor with GPU shaders, bezier keyframes, and upcoming desktop suite." },
    ],
};

import { component$, useSignal } from "@builder.io/qwik";
import type { DocumentHead } from "@builder.io/qwik-city";

interface Article {
    id: string;
    title: string;
    summary: string;
    content: string[];
    category: "Architecture" | "GPU Shaders" | "AI Subtitles" | "Performance";
    date: string;
    readTime: string;
    isFeatured?: boolean;
}

const ARTICLES: Article[] = [
    {
        id: "rust-egl-mobile-compositor",
        title: "Zero-Lag 60 FPS Mobile Compositor in Rust & EGL",
        summary: "Decoupling Android render loops from UI events via Rust, C++ JNI, and direct EGL framebuffer swaps.",
        content: [
            "Mobile video editing requires exact frame synchronization to eliminate audio drift and frame drops.",
            "After Motion runs a multi-threaded Rust compositor managing OpenGL ES 3.0 and WebGPU textures directly on GPU framebuffers.",
            "By avoiding CPU byte copies and using EGLImage textures, frames update in under 4ms for consistent 60 FPS playback."
        ],
        category: "Architecture",
        date: "July 24, 2026",
        readTime: "7 min read",
        isFeatured: true,
    },
    {
        id: "on-device-ai-subtitles",
        title: "Offline Neural Subtitles & Word Alignment",
        summary: "Generating time-stamped captions completely on-device without cloud uploads or API latency.",
        content: [
            "Cloud transcription adds network delay and sends creator audio off-device.",
            "After Motion runs an optimized local transcription pipeline directly against memory buffers.",
            "Timed tokens automatically map to timeline tracks with frame-accurate alignment."
        ],
        category: "AI Subtitles",
        date: "July 12, 2026",
        readTime: "5 min read",
    },
    {
        id: "frame-accurate-audio-scrubbing",
        title: "Touch-Responsive Audio Waveform Scrubbing",
        summary: "Lock-free Rust ring buffers and instanced GPU waveforms for zero-click audio scrubbing.",
        content: [
            "Real-time audio scrubbing requires instant waveform feedback and smooth sample interpolation.",
            "Our Rust audio mixer decodes AAC/MP3 streams into float PCM buffers on dedicated worker threads.",
            "Waveform vertices render on GPU via instanced draws for lag-free pinch-to-zoom."
        ],
        category: "Performance",
        date: "June 28, 2026",
        readTime: "6 min read",
    },
    {
        id: "gpu-shaders-color-grading",
        title: "Real-Time Fragment Shaders & 3D LUT Grading",
        summary: "How After Motion samples trilinear LUTs, glow passes, and keyframed effects at 60 FPS.",
        content: [
            "Color grading transformations run per-pixel across high-resolution video layers.",
            "After Motion samples 3D LUT textures directly inside GPU shaders with trilinear filtering.",
            "Animated parameters smoothly interpolate across bezier keyframes without blocking UI touch input."
        ],
        category: "GPU Shaders",
        date: "June 14, 2026",
        readTime: "4 min read",
    },
];

export default component$(() => {
    const selectedCategory = useSignal<string>("All");
    const activeArticle = useSignal<Article | null>(null);

    const categories = ["All", "Architecture", "GPU Shaders", "AI Subtitles", "Performance"];

    const filteredArticles = ARTICLES.filter(
        (a) => selectedCategory.value === "All" || a.category === selectedCategory.value
    );

    const featuredArticle = ARTICLES.find((a) => a.isFeatured);

    return (
        <div class="relative bg-transparent text-[#1b1b21] dark:text-[#e2e8f0] min-h-screen overflow-x-hidden">
            {/* Header with Home Page Grid Mesh */}
            <section class="relative border-b border-[#c6c5d3] dark:border-[#1e2230]">
                <div class="absolute inset-0 z-0 pointer-events-none">
                    <div class="hero-grid-mesh" />
                    <div class="hero-grid-fade" />
                </div>

                <div class="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 md:px-12 pt-8 sm:pt-12">
                    <nav class="flex items-center gap-2 mb-5 text-xs font-['JetBrains_Mono',monospace] text-[#767683]" aria-label="Breadcrumb">
                        <a href="/products" class="hover:text-[#1E60FE] transition-colors">Products</a>
                        <span>/</span>
                        <a href="/products/after-motion" class="hover:text-[#1E60FE] transition-colors">After Motion</a>
                        <span>/</span>
                        <span class="text-[#1b1b21] font-medium">Engineering Journal</span>
                    </nav>

                    <div class="mb-6">
                        <p class="text-xs font-['JetBrains_Mono',monospace] uppercase tracking-wider text-[#1E60FE] font-semibold mb-1.5">
                            After Motion · Engineering
                        </p>
                        <h1 class="font-['Syne',sans-serif] text-2xl sm:text-4xl font-bold text-[#1b1b21] leading-tight mb-2">
                            Mobile Compositor &amp; GPU Notes
                        </h1>
                        <p class="text-[#454651] text-sm sm:text-base max-w-xl">
                            Architecture notes on Rust compositing, GPU shaders, and low-latency media pipelines.
                        </p>
                    </div>

                    <div class="flex items-center gap-5 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                        {categories.map((cat) => (
                            <button
                                type="button"
                                key={cat}
                                onClick$={() => (selectedCategory.value = cat)}
                                class={`pb-3 text-xs font-['JetBrains_Mono',monospace] whitespace-nowrap transition-colors cursor-pointer border-b-2 ${
                                    selectedCategory.value === cat
                                        ? "border-[#1E60FE] text-[#1E60FE] font-semibold"
                                        : "border-transparent text-[#767683] hover:text-[#1b1b21]"
                                }`}
                            >
                                {cat}
                            </button>
                        ))}
                    </div>
                </div>
            </section>

            {/* Open White Editorial Feed */}
            <section class="bg-white/80 dark:bg-[#07080d]/60">
                <div class="max-w-7xl mx-auto px-4 sm:px-6 md:px-12 py-10 sm:py-12">
                    {selectedCategory.value === "All" && featuredArticle && (
                        <div
                            class="mb-8 pl-4 sm:pl-5 border-l-2 border-[#1E60FE] cursor-pointer group"
                            onClick$={() => (activeArticle.value = featuredArticle)}
                        >
                            <div class="flex items-center gap-3 mb-1.5 text-xs font-['JetBrains_Mono',monospace]">
                                <span class="text-[#1E60FE] font-semibold uppercase tracking-wider">Featured</span>
                                <span class="text-[#c6c5d3]">·</span>
                                <span class="text-[#767683]">{featuredArticle.date}</span>
                            </div>
                            <h2 class="font-['Syne',sans-serif] text-lg sm:text-2xl font-bold text-[#1b1b21] mb-1.5 group-hover:text-[#1E60FE] transition-colors">
                                {featuredArticle.title}
                            </h2>
                            <p class="text-xs sm:text-sm text-[#454651] leading-relaxed mb-2 max-w-2xl">
                                {featuredArticle.summary}
                            </p>
                            <span class="text-xs font-['JetBrains_Mono',monospace] font-semibold text-[#1E60FE]">
                                {featuredArticle.readTime} · Read &rarr;
                            </span>
                        </div>
                    )}

                    <div class="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6 border-t border-[#c6c5d3] pt-6">
                        {filteredArticles.map((article) => (
                            <article
                                key={article.id}
                                onClick$={() => (activeArticle.value = article)}
                                class="pb-5 border-b border-[#c6c5d3]/60 cursor-pointer group flex flex-col justify-between"
                            >
                                <div>
                                    <div class="flex items-center justify-between text-xs font-['JetBrains_Mono',monospace] mb-1.5 text-[#767683]">
                                        <span class="text-[#1E60FE] font-medium">{article.category}</span>
                                        <span>{article.date}</span>
                                    </div>
                                    <h3 class="font-['Syne',sans-serif] font-bold text-base text-[#1b1b21] mb-1.5 group-hover:text-[#1E60FE] transition-colors leading-snug">
                                        {article.title}
                                    </h3>
                                    <p class="text-xs sm:text-sm text-[#454651] leading-relaxed mb-2.5">
                                        {article.summary}
                                    </p>
                                </div>
                                <div class="flex items-center justify-between text-xs font-['JetBrains_Mono',monospace]">
                                    <span class="text-[#767683]">{article.readTime}</span>
                                    <span class="font-semibold text-[#1E60FE] group-hover:translate-x-0.5 transition-transform">
                                        Read &rarr;
                                    </span>
                                </div>
                            </article>
                        ))}
                    </div>
                </div>
            </section>

            {/* Clean Article Reader Modal (4px radius) */}
            {activeArticle.value && (
                <div
                    class="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
                    onClick$={() => (activeArticle.value = null)}
                >
                    <div
                        class="bg-white border border-[#c6c5d3] rounded-[4px] p-5 sm:p-7 max-w-xl w-full max-h-[85vh] overflow-y-auto shadow-2xl relative"
                        onClick$={(e) => e.stopPropagation()}
                    >
                        <button
                            type="button"
                            onClick$={() => (activeArticle.value = null)}
                            class="absolute top-3.5 right-3.5 text-[#767683] hover:text-[#1b1b21] text-xl font-bold px-2 py-0.5 cursor-pointer"
                            aria-label="Close"
                        >
                            &times;
                        </button>
                        <div class="flex items-center gap-2.5 mb-2.5 text-xs font-['JetBrains_Mono',monospace]">
                            <span class="text-[#1E60FE] font-semibold uppercase tracking-wider">
                                {activeArticle.value.category}
                            </span>
                            <span class="text-[#c6c5d3]">·</span>
                            <span class="text-[#767683]">{activeArticle.value.date}</span>
                        </div>
                        <h2 class="font-['Syne',sans-serif] text-xl sm:text-2xl font-bold text-[#1b1b21] mb-4 leading-snug pr-6">
                            {activeArticle.value.title}
                        </h2>
                        <div class="space-y-3.5 text-sm text-[#454651] leading-relaxed">
                            {activeArticle.value.content.map((p, i) => (
                                <p key={i}>{p}</p>
                            ))}
                        </div>
                        <div class="mt-6 pt-4 border-t border-[#c6c5d3] flex items-center justify-between">
                            <span class="text-xs text-[#767683] font-['JetBrains_Mono',monospace]">
                                {activeArticle.value.readTime}
                            </span>
                            <button
                                type="button"
                                onClick$={() => (activeArticle.value = null)}
                                class="px-4 py-2 bg-[#1E60FE] hover:bg-[#1650E0] text-white font-medium text-xs rounded-[4px] transition-colors cursor-pointer"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
});

export const head: DocumentHead = {
    title: "After Motion Blog — Mobile Compositor & GPU Engineering",
    meta: [
        { name: "description", content: "Technical notes and architecture articles for After Motion — mobile GPU compositing, Rust engine, and audio DSP." },
    ],
};

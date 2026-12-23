import {
    GOOGLE_CLIENT_ID,
    apiFetchJson,
    buildAuthHref,
    ensureGoogleGsi,
    finishAuthSession,
    warmUpBackend,
} from "~/lib/api";
import { component$, useSignal, useVisibleTask$, $ } from "@builder.io/qwik";
import { DocumentHead, useNavigate } from "@builder.io/qwik-city";
import { notify } from "~/lib/notify";

export default component$(() => {
    const authType = useSignal<"email" | "phone">("email");
    const email = useSignal("");
    const phoneNumber = useSignal("");
    const password = useSignal("");
    const isLoading = useSignal(false);
    const signupHref = useSignal("/auth/signup");
    const nav = useNavigate();

    useVisibleTask$(() => {
        signupHref.value = buildAuthHref("/auth/signup");
        warmUpBackend();
        ensureGoogleGsi().catch(() => {});
    });

    const handleLogin = $(async () => {
        const cleanEmail = email.value.trim().toLowerCase();
        const cleanPhone = phoneNumber.value.trim();

        if (authType.value === "email") {
            if (!cleanEmail) {
                notify.error("Please enter your email address.");
                return;
            }
            const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
            if (!emailRegex.test(cleanEmail)) {
                notify.error("Invalid email format. Please check for typos.");
                return;
            }
        }
        if (authType.value === "phone" && !cleanPhone) {
            notify.error("Please enter your phone number.");
            return;
        }
        if (!password.value) {
            notify.error("Please enter your password.");
            return;
        }

        const payload = authType.value === "email"
            ? { email: cleanEmail, password: password.value }
            : { phoneNumber: cleanPhone, password: password.value };

        isLoading.value = true;

        try {
            const data = await apiFetchJson("/api/auth/login", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(payload),
            });

            notify.success("Sign-in successful! Redirecting...");
            finishAuthSession(data, nav);
        } catch (err: any) {
            notify.error(err.message || "Something went wrong. Please try again.");
        } finally {
            isLoading.value = false;
        }
    });

    const handleGoogleLogin = $(async () => {
        isLoading.value = true;

        try {
            const google = await ensureGoogleGsi();
            if (google?.accounts?.oauth2) {
                const client = google.accounts.oauth2.initTokenClient({
                    client_id: GOOGLE_CLIENT_ID,
                    scope: "email profile openid",
                    error_callback: () => {
                        notify.error("Google sign-in popup was closed or blocked.");
                        isLoading.value = false;
                    },
                    callback: async (tokenResponse: any) => {
                        if (tokenResponse.error || !tokenResponse.access_token) {
                            notify.error("Google sign-in was canceled or closed.");
                            isLoading.value = false;
                            return;
                        }
                        try {
                            const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
                                headers: { Authorization: `Bearer ${tokenResponse.access_token}` }
                            });
                            if (!userRes.ok) {
                                throw new Error("Failed to fetch Google account profile.");
                            }
                            const userInfo = await userRes.json();

                            const data = await apiFetchJson("/api/auth/google", {
                                method: "POST",
                                headers: {
                                    "Content-Type": "application/json",
                                },
                                body: JSON.stringify({
                                    googleId: userInfo.sub,
                                    email: userInfo.email,
                                    firstName: userInfo.given_name || userInfo.name || "User",
                                    lastName: userInfo.family_name || "",
                                }),
                            });

                            notify.success("Google authentication successful! Redirecting...");
                            finishAuthSession(data, nav);
                        } catch (err: any) {
                            notify.error(err.message || "Google sign-in error. Please try again.");
                        } finally {
                            isLoading.value = false;
                        }
                    }
                });
                client.requestAccessToken();
            } else if (google?.accounts?.id) {
                google.accounts.id.initialize({
                    client_id: GOOGLE_CLIENT_ID,
                    callback: async (response: any) => {
                        try {
                            const payload = JSON.parse(atob(response.credential.split(".")[1]));
                            const data = await apiFetchJson("/api/auth/google", {
                                method: "POST",
                                headers: {
                                    "Content-Type": "application/json",
                                },
                                body: JSON.stringify({
                                    googleId: payload.sub,
                                    email: payload.email,
                                    firstName: payload.given_name || payload.name || "User",
                                    lastName: payload.family_name || "",
                                }),
                            });

                            notify.success("Google authentication successful! Redirecting...");
                            finishAuthSession(data, nav);
                        } catch (err: any) {
                            notify.error(err.message || "Google sign-in error. Please try again.");
                        } finally {
                            isLoading.value = false;
                        }
                    }
                });
                google.accounts.id.prompt((notification: any) => {
                    if (
                        notification?.isNotDisplayed?.() ||
                        notification?.isSkippedMoment?.() ||
                        notification?.isDismissedMoment?.()
                    ) {
                        isLoading.value = false;
                    }
                });
            } else {
                throw new Error("Google Sign-In is initializing. Please try again in a moment.");
            }
        } catch (err: any) {
            notify.error(err.message || "Google sign-in failed. Please try again.");
            isLoading.value = false;
        }
    });

    return (
        <section class="max-w-7xl mx-auto px-6 md:px-12 py-16 md:py-24 flex items-center justify-center min-h-[calc(100vh-16rem)] bg-theme-bg transition-colors duration-200">
            <div class="w-full max-w-lg bg-theme-card border border-theme rounded-xl shadow-xl p-8 md:p-10 relative overflow-hidden transition-all">
                <div class="text-center mb-8">
                    <h1 class="font-['Syne',sans-serif] text-3xl font-bold text-theme-primary mb-2">
                        Developer Portal
                    </h1>
                    <p class="text-sm text-theme-secondary max-w-sm mx-auto">
                        Sign in to Zenthra Developer Accounts to access active configurations and telemetry dashboards.
                    </p>
                </div>

                {/* Login Form */}
                <form preventdefault:submit onSubmit$={handleLogin} class="space-y-4 mb-6">
                    <div>
                        <label class="block text-xs font-bold text-theme-primary mb-1.5">Email Address</label>
                        <input 
                            type="email" 
                            placeholder="name@domain.com" 
                            value={email.value}
                            onInput$={(e) => email.value = (e.target as HTMLInputElement).value}
                            class="w-full border border-theme rounded-lg p-2.5 text-sm outline-none bg-theme-elevated text-theme-primary focus:border-indigo-500 transition-colors" 
                            disabled={isLoading.value}
                            required
                        />
                    </div>

                    <div>
                        <div class="flex justify-between items-center mb-1.5">
                            <label class="block text-xs font-bold text-theme-primary">Password</label>
                            <a href="/auth/forgot-password" class="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline font-semibold">Forgot Password?</a>
                        </div>
                        <input 
                            type="password" 
                            placeholder="••••••••" 
                            value={password.value}
                            onInput$={(e) => password.value = (e.target as HTMLInputElement).value}
                            class="w-full border border-theme rounded-lg p-2.5 text-sm outline-none bg-theme-elevated text-theme-primary focus:border-indigo-500 transition-colors" 
                            disabled={isLoading.value}
                            required
                        />
                    </div>

                    <button 
                        type="submit" 
                        class={[
                            "w-full py-2.5 text-white font-medium rounded-lg text-sm transition-all duration-200 cursor-pointer",
                            isLoading.value ? "bg-neutral-300 dark:bg-white/10 cursor-not-allowed text-neutral-500" : "bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98]"
                        ].join(" ")}
                        disabled={isLoading.value}
                    >
                        {isLoading.value ? "Signing In..." : "Sign In"}
                    </button>
                </form>

                <div class="relative my-6">
                    <div class="absolute inset-0 flex items-center">
                        <div class="w-full border-t border-theme" />
                    </div>
                    <div class="relative flex justify-center text-xs uppercase">
                        <span class="bg-theme-card px-2 text-theme-muted font-mono text-[10px] tracking-wider">
                            OR CONTINUE WITH
                        </span>
                    </div>
                </div>

                <button
                    type="button"
                    onClick$={handleGoogleLogin}
                    disabled={isLoading.value}
                    class="w-full py-2.5 px-4 bg-theme-elevated hover:bg-theme-card border border-theme rounded-lg text-xs font-semibold text-theme-primary flex items-center justify-center gap-2.5 transition-all cursor-pointer mb-6"
                >
                    <svg class="w-4 h-4" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"/>
                        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.27v3.15C3.25 21.3 7.31 24 12 24z"/>
                        <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.27C.46 8.2.0 10.04.0 12s.46 3.8 1.27 5.42l4.01-3.15z"/>
                        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.25 2.7 1.27 6.58l4.01 3.15c.95-2.83 3.6-4.98 6.72-4.98z"/>
                    </svg>
                    <span>Sign in with Google</span>
                </button>

                <div class="text-center mt-6 space-y-2">
                    <p class="text-xs text-neutral-500 dark:text-[#94a3b8]">
                        Don't have an account?{" "}
                        <a href={signupHref.value} class="text-indigo-600 dark:text-indigo-400 hover:underline font-bold">
                            Create account
                        </a>
                    </p>
                    <div>
                        <a href="/" class="text-xs text-neutral-400 dark:text-[#64748b] hover:text-neutral-700 dark:hover:text-white font-bold transition-colors">
                            &larr; Back to Home
                        </a>
                    </div>
                </div>
            </div>
        </section>
    );
});

export const head: DocumentHead = {
    title: "Sign In — Zenthra Developer Portal",
    meta: [
        { name: "description", content: "Access your Zenthra Developer Workspace." },
    ],
    scripts: [
        {
            props: {
                src: "https://accounts.google.com/gsi/client",
                async: true,
                defer: true,
            }
        }
    ]
};

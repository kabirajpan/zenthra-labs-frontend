import type { RequestHandler } from "@builder.io/qwik-city";

export const onGet: RequestHandler = async ({ redirect, url }) => {
    throw redirect(301, `/products/after-motion/pricing${url.search}`);
};

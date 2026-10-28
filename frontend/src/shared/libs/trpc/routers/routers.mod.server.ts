import { productsRouter } from "#/domains/products/products-router.mod.server";
import { createTRPCRouter } from "#/shared/libs/trpc/utils/initializer/initializer.mod.server";

export const appRouter = createTRPCRouter({
  products: productsRouter,
});

export type AppRouter = typeof appRouter;

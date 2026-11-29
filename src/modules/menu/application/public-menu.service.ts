import { managedImagePath } from "../../../common/tenancy/managed-image-path";
import { Inject } from "@nestjs/common";
import { RUNTIME_CONFIG, type RuntimeConfig } from "../../../common/config/runtime-config";
import { assertPublicTenant } from "../../../common/tenancy/public-tenant";
import { Injectable, NotFoundException } from "@nestjs/common";
import { sql } from "kysely";
import { DatabaseService } from "../../../database/database.service";
import { decodeDisplayCursor, encodeDisplayCursor } from "../../../common/pagination/keyset";
import { requireOperationalEntitlements } from "../../../common/subscription/operational-entitlement";
import type { PublicCategoryDto, MenuPageDto, PublicProductListQueryDto, PublicMenuDto, PublicRestaurantDto, PublicRestaurantIdentityDto } from "../presentation/menu.dto";
import { categoryDto } from "./categories.service";
import { imagesForProducts, productDto } from "./products.service";

@Injectable()
export class PublicMenuService {
  constructor(private readonly database: DatabaseService, @Inject(RUNTIME_CONFIG) private readonly config: RuntimeConfig) {}

  async restaurantIdentity(subdomain: string): Promise<PublicRestaurantIdentityDto> {
    const restaurant = await this.database.db.selectFrom("restaurants")
      .select(["id", "name", "subdomain", "logo_url", "primary_color", "secondary_color", "font_family", "menu_font_family"]).where("subdomain", "=", subdomain)
      .where("is_active", "=", true).where("domain_status", "=", "ready").executeTakeFirst();
    if (!restaurant || !restaurant.subdomain) throw new NotFoundException("Restaurant not found");
    return { id: restaurant.id, name: restaurant.name, subdomain: restaurant.subdomain, branding: { logoUrl: restaurant.logo_url, logoPath: managedImagePath(restaurant.logo_url, restaurant.id, this.config.mediaStorage?.publicOrigin), primaryColor: restaurant.primary_color, secondaryColor: restaurant.secondary_color, menuFontFamily: restaurant.menu_font_family, fontFamily: restaurant.font_family } };
  }

  async restaurantBySubdomain(subdomain: string): Promise<PublicRestaurantDto> {
    const restaurant = await this.restaurantIdentity(subdomain);
    await requireOperationalEntitlements(this.database.db, restaurant.id, "menu");
    const branches = await this.database.db.selectFrom("branches").select(["id", "name", "slug"])
      .where("restaurant_id", "=", restaurant.id).where("is_active", "=", true)
      .orderBy("created_at", "asc").orderBy("id", "asc").execute();
    return { ...restaurant, branches };
  }

  private async resolveBranch(slug: string, origin?: string) {
    const branch = await this.database.db.selectFrom("branches")
      .innerJoin("restaurants", "restaurants.id", "branches.restaurant_id")
      .select([
        "branches.id", "branches.name", "branches.slug", "branches.currency",
        "branches.restaurant_id", "restaurants.name as restaurant_name",
        "restaurants.logo_url", "restaurants.primary_color", "restaurants.secondary_color", "restaurants.font_family", "restaurants.menu_font_family",
        "restaurants.subdomain as restaurant_subdomain", "restaurants.domain_status as restaurant_domain_status",
        "branches.is_active", "restaurants.is_active as restaurant_active",
      ])
      .where("branches.slug", "=", slug).executeTakeFirst();
    if (!branch || !branch.is_active || !branch.restaurant_active) {
      throw new NotFoundException("Menu not found");
    }
    assertPublicTenant(origin, this.config.restaurantBaseDomain, branch);
    await requireOperationalEntitlements(this.database.db, branch.restaurant_id, "menu");
    return branch;
  }

  async categories(slug: string, query: MenuPageDto, origin?: string) {
    const branch = await this.resolveBranch(slug, origin);
    let select = this.database.db.selectFrom("categories").selectAll()
      .where("branch_id", "=", branch.id).where("archived_at", "is", null).where("is_active", "=", true);
    if (query.search) select = select.where(sql<boolean>`position(lower(${query.search}) in lower(name)) > 0`);
    if (query.cursor) {
      const cursor = decodeDisplayCursor(query.cursor);
      select = select.where(sql<boolean>`(sort_order,id) > (${cursor.sortOrder}::int,${cursor.id}::uuid)`);
    }
    const result = await select.orderBy("sort_order", "asc").orderBy("id", "asc").limit(query.limit + 1).execute();
    const hasMore = result.length > query.limit;
    const rows = result.slice(0, query.limit);
    const last = rows.at(-1);
    const ids = rows.map(row => row.id);
    const products = this.database.db.selectFrom("products")
      .where("products.branch_id", "=", branch.id).where("products.archived_at", "is", null)
      .where("products.is_visible", "=", true);
    const [counts, covers] = ids.length ? await Promise.all([
      products.where("products.category_id", "in", ids)
        .select("products.category_id").select(sql<string>`count(*)`.as("product_count"))
        .groupBy("products.category_id").execute(),
      products.where("products.category_id", "in", ids)
        .innerJoin("product_images", "product_images.product_id", "products.id")
        .where("product_images.restaurant_id", "=", branch.restaurant_id)
        .select(["products.category_id", "product_images.url"])
        .distinctOn("products.category_id").orderBy("products.category_id")
        .orderBy("products.sort_order").orderBy("products.id")
        .orderBy("product_images.sort_order").orderBy("product_images.id").execute(),
    ]) : [[], []] as const;
    const countById = new Map(counts.map(row => [row.category_id, Number(row.product_count)]));
    const coverById = new Map(covers.map(row => [row.category_id, row.url]));
    const data: PublicCategoryDto[] = rows.map(row => ({
      ...categoryDto(row, this.config.mediaStorage?.publicOrigin),
      productCount: countById.get(row.id) ?? 0,
      coverImageUrl: coverById.get(row.id) ?? null,
    }));
    return { data, meta: { hasMore, nextCursor: hasMore && last
      ? encodeDisplayCursor({ sortOrder: last.sort_order, id: last.id }) : null } };
  }

  async list(slug: string, query: PublicProductListQueryDto, origin?: string): Promise<{ data: PublicMenuDto; meta: { hasMore: boolean; nextCursor: string | null } }> {
    const branch = await this.resolveBranch(slug, origin);
    let select = this.database.db.selectFrom("products")
      .innerJoin("categories", (join) => join.onRef("categories.id", "=", "products.category_id")
        .onRef("categories.branch_id", "=", "products.branch_id"))
      .selectAll("products")
      .where("products.branch_id", "=", branch.id).where("products.archived_at", "is", null)
      .where("products.is_visible", "=", true)
      .where("categories.archived_at", "is", null).where("categories.is_active", "=", true);
    if (query.categoryId) select = select.where("products.category_id", "=", query.categoryId);
    if (query.search) select = select.where(sql<boolean>`position(lower(${query.search}) in lower(products.name)) > 0`);
    if (query.cursor) {
      const cursor = decodeDisplayCursor(query.cursor);
      select = select.where(sql<boolean>`(products.sort_order,products.id) > (${cursor.sortOrder}::int,${cursor.id}::uuid)`);
    }
    const result = await select.orderBy("products.sort_order", "asc").orderBy("products.id", "asc")
      .limit(query.limit + 1).execute();
    const hasMore = result.length > query.limit;
    const page = result.slice(0, query.limit);
    const images = await imagesForProducts(this.database.db, page.map((row) => row.id), this.config.mediaStorage?.publicOrigin);
    const categoryIds = [...new Set(page.map((row) => row.category_id))];
    const categories = categoryIds.length ? await this.database.db.selectFrom("categories").selectAll()
      .where("id", "in", categoryIds).execute() : [];
    const last = page.at(-1);
    return {
      data: {
        restaurant: { name: branch.restaurant_name, branding: { logoUrl: branch.logo_url, logoPath: managedImagePath(branch.logo_url, branch.restaurant_id, this.config.mediaStorage?.publicOrigin), primaryColor: branch.primary_color, secondaryColor: branch.secondary_color, menuFontFamily: branch.menu_font_family, fontFamily: branch.font_family } },
        branch: { name: branch.name, slug: branch.slug, currency: branch.currency },
        products: page.map((row) => productDto(row, images.get(row.id) ?? [])),
        categories: categories.map(row => categoryDto(row, this.config.mediaStorage?.publicOrigin)),
      },
      meta: { hasMore, nextCursor: hasMore && last
        ? encodeDisplayCursor({ sortOrder: last.sort_order, id: last.id }) : null },
    };
  }
}

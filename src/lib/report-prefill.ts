import type { VisionData } from "@/lib/agents/schemas";

/**
 * Form values suggested from a Vision Agent result. Never overwrites a name or
 * description the user already typed, and ignores an "Unknown" brand.
 */
export function visionPrefill(
  data: Pick<VisionData, "category" | "color" | "brand" | "object_type" | "distinguishing_features">,
  current: { itemName: string; description: string },
): Record<string, string> {
  const values: Record<string, string> = { category: data.category };
  if (data.color.length) values.colour = data.color.join(", ");
  if (data.brand && data.brand.toLowerCase() !== "unknown") values.brand = data.brand;
  if (!current.itemName.trim()) values.itemName = data.object_type;
  if (!current.description.trim()) values.description = [data.object_type, ...data.distinguishing_features].join(". ");
  return values;
}

import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { randomUUID } from 'expo-crypto';
import { supabase } from './supabase';
import { getMyStore } from './store';
import { getManagedCategories } from './products';
import { invalidateCache } from './cache';
import { productEditorPayload } from './productEditorForm';
import { DISCOUNT_COLUMNS, discountPayload } from './discounts';

export async function getProductForEdit(id) {
  const { org } = await getMyStore();
  const [{ data, error }, categories] = await Promise.all([
    supabase.from('products').select(`id, organization_id, name, base_price, description, status, video_url, updated_at, ${DISCOUNT_COLUMNS}, product_images(id, url, sort_order, is_primary), product_categories(category_id), variant_groups(id, name, is_required, sort_order, created_at, variant_options(id, name, price_modifier, is_active, sort_order, created_at))`)
      .eq('id', id).eq('organization_id', org.id).eq('is_active', true).single(),
    getManagedCategories({ forceRefresh: true }),
  ]);
  if (error || !data) throw new Error('No se pudo cargar el producto. Vuelve al listado e inténtalo nuevamente.');
  return { product: data, categories };
}

async function uploadMedia(media, organizationId, productId) {
  if (!media?.asset) return media?.uri || null;
  if (media.uploadedUrl) return media.uploadedUrl;
  const asset = media.asset;
  const isVideo = asset.type === 'video';
  const limit = (isVideo ? 25 : 10) * 1024 * 1024;
  if (asset.fileSize > limit) throw new Error(isVideo ? 'El video debe pesar menos de 25 MB.' : 'La imagen debe pesar menos de 10 MB.');
  const body = Platform.OS === 'web' ? await (asset.file || await fetch(asset.uri).then(response => response.blob())).arrayBuffer() : await new File(asset.uri).arrayBuffer();
  if (body.byteLength > limit) throw new Error(isVideo ? 'El video debe pesar menos de 25 MB.' : 'La imagen debe pesar menos de 10 MB.');
  const contentType = asset.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg');
  const extension = (asset.fileName || asset.uri).split('.').pop()?.split('?')[0];
  const safeExtension = /^[a-z0-9]{2,5}$/i.test(extension || '') ? extension.toLowerCase() : isVideo ? 'mp4' : 'jpg';
  const path = `products/${organizationId}/${productId}/${randomUUID()}.${safeExtension}`;
  const { error } = await supabase.storage.from('images').upload(path, body, { contentType, upsert: false });
  if (error) throw new Error('No se pudo subir el archivo. Revisa la conexión e inténtalo otra vez.');
  // Retain a successful upload for a safe retry if the later database save fails.
  media.uploadedUrl = supabase.storage.from('images').getPublicUrl(path).data.publicUrl;
  return media.uploadedUrl;
}

export async function saveEditedProduct(product, draft, initial, onProgress = () => {}) {
  const payload = productEditorPayload(draft, initial);
  const { org } = await getMyStore();
  if (product.organization_id !== org.id) throw new Error('La tienda cambió. Vuelve a abrir el producto.');
  onProgress('Guardando archivos…');
  const images = [];
  for (const image of draft.images) images.push({ id: image.id, url: await uploadMedia(image, org.id, product.id) });
  const video = await uploadMedia(draft.video, org.id, product.id);
  onProgress('Guardando producto…');
  const { data, error } = await supabase.rpc('save_mobile_product', {
    p_product_id: product.id, p_expected_updated_at: product.updated_at,
    p_data: { ...payload, images, video_url: video },
  });
  if (error || !data?.id) throw new Error(error?.message || 'No se pudo confirmar el guardado. Vuelve a cargar el producto antes de reintentar.');
  // El descuento va aparte (la función save_mobile_product no lo conoce); solo si cambió.
  if (JSON.stringify(draft.discount) !== JSON.stringify(initial.discount)) {
    try {
      const { error: discountError } = await supabase.from('products').update(discountPayload(draft.discount))
        .eq('id', product.id).eq('organization_id', org.id);
      if (discountError) throw discountError;
    } catch {
      throw new Error('El producto se guardó, pero no el descuento. Vuelve a intentarlo.');
    }
  }
  await Promise.all([
    invalidateCache(`product-management:v4:${org.id}`), invalidateCache(`products:v4:${org.id}`),
    invalidateCache(`product-options:v3:${product.id}`),
  ]);
  return data;
}

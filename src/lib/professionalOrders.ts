import { supabase } from './supabase';

export type Timezone = 'Asia/Jakarta' | 'Asia/Makassar' | 'Asia/Jayapura';

export type ProfessionalFixedPriceOrder = {
  success: true;
  project_order_id: string;
  amount: number;
  start_at: string;
  end_at: string;
};

export function professionalOrders() {
  return {
    async bookNow(
      serviceId: string,
      start: Date,
      units: number,
      brief: string,
      timezone: Timezone,
    ): Promise<ProfessionalFixedPriceOrder> {
      if (!serviceId || !Number.isFinite(start.getTime())) {
        throw new Error('Layanan atau jadwal pesanan tidak valid.');
      }
      const { data, error } = await (supabase as any).rpc('create_professional_fixed_price_order', {
        p_service_id: serviceId,
        p_start_at: start.toISOString(),
        p_units: units,
        p_brief: brief,
        p_timezone: timezone,
      });
      if (error) throw new Error(error.message || 'Pesanan gagal dibuat.');
      if (!data || data.success !== true || typeof data.project_order_id !== 'string') {
        throw new Error('Server tidak mengembalikan nomor pesanan yang valid.');
      }
      return data as ProfessionalFixedPriceOrder;
    },
  };
}

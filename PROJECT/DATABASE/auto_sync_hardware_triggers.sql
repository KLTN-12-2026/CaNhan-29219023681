-- ============================================================================
-- PCSTORE: Universal Auto-Sync Triggers for All 9 Hardware Tables -> products
-- Whenever a row is INSERTed into cpus, mainboards, rams, gpus, ssds, hdds,
-- psus, cases, or cpu_coolers with product_id IS NULL, PostgreSQL automatically
-- creates the matching product + product_specifications and links product_id.
-- Supports both price_vnd (VNĐ) and price_usd (auto-detects VNĐ >= 100,000 or
-- converts USD -> VNĐ at 25,500).
-- ============================================================================

-- 1. Widen price_usd to numeric(15,2) and add optional price_vnd column on all 9 tables
DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['cpus','mainboards','rams','gpus','ssds','hdds','psus','cases','cpu_coolers']
    LOOP
        EXECUTE format('ALTER TABLE %I ALTER COLUMN price_usd TYPE numeric(15,2)', t);
        EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS price_vnd numeric(15,2)', t);
    END LOOP;
END $$;

-- 2. Price resolver: prefers price_vnd, falls back to price_usd (auto-detects VNĐ vs USD)
CREATE OR REPLACE FUNCTION resolve_vnd_price(p_vnd numeric, p_usd numeric, p_fallback numeric DEFAULT 2990000)
RETURNS numeric(15,2)
LANGUAGE plpgsql
AS $$
BEGIN
    IF p_vnd IS NOT NULL AND p_vnd > 0 THEN
        RETURN ROUND(p_vnd);
    END IF;
    IF p_usd IS NOT NULL AND p_usd >= 100000 THEN
        RETURN ROUND(p_usd);
    END IF;
    IF p_usd IS NOT NULL AND p_usd > 0 THEN
        RETURN GREATEST(190000, ROUND((p_usd * 25500) / 10000.0) * 10000);
    END IF;
    RETURN p_fallback;
END;
$$;

-- 3. Universal product + specification creator
CREATE OR REPLACE FUNCTION upsert_hardware_product(
    p_category_name text,
    p_category_slug text,
    p_prefix text,
    p_model_name text,
    p_brand text,
    p_price numeric,
    p_image text,
    p_type text,
    p_badge text,
    p_description text,
    p_socket text,
    p_ram_type text,
    p_wattage integer,
    p_specs jsonb
)
RETURNS uuid
LANGUAGE plpgsql
AS $$
DECLARE
    v_cat_id uuid;
    v_prod_id uuid := gen_random_uuid();
    v_base_slug text;
    v_slug text;
    v_sku text;
    v_old_price bigint;
    v_spec_doc jsonb;
BEGIN
    SELECT id INTO v_cat_id
    FROM categories
    WHERE lower(name) = lower(p_category_name) OR lower(slug) = lower(p_category_slug)
    LIMIT 1;

    IF v_cat_id IS NULL THEN
        v_cat_id := gen_random_uuid();
        INSERT INTO categories (id, name, slug) VALUES (v_cat_id, p_category_name, p_category_slug);
    END IF;

    v_base_slug := p_prefix || '-' || trim(both '-' from regexp_replace(lower(p_model_name), '[^a-z0-9]+', '-', 'g'));
    v_slug := left(v_base_slug, 140);
    IF EXISTS (SELECT 1 FROM products WHERE slug = v_slug) THEN
        v_slug := left(v_base_slug, 130) || '-' || substr(replace(v_prod_id::text, '-', ''), 1, 6);
    END IF;

    v_sku := upper(p_prefix || '-' || left(regexp_replace(COALESCE(p_brand, 'PC'), '[^A-Za-z0-9]', '', 'g'), 4) || '-' || substr(replace(v_prod_id::text, '-', ''), 1, 6));

    v_old_price := (ROUND((p_price * 1.12) / 10000.0) * 10000)::bigint;

    INSERT INTO products (id, category_id, name, slug, sku, price, stock_quantity, thumbnail_url, is_active, created_at, updated_at)
    VALUES (v_prod_id, v_cat_id, p_model_name, v_slug, v_sku, p_price, 15, p_image, true, NOW(), NOW());

    v_spec_doc := jsonb_build_object(
        'brand', COALESCE(p_brand, 'Chính hãng'),
        'type', p_type,
        'oldPrice', v_old_price,
        'badge', COALESCE(NULLIF(p_badge, ''), 'CHÍNH HÃNG'),
        'rating', 4.9,
        'reviews', 18,
        'description', p_description,
        'socket', p_socket,
        'ramType', p_ram_type,
        'wattage', p_wattage,
        'specs', COALESCE(p_specs, '[]'::jsonb)
    );

    INSERT INTO product_specifications (product_id, specs)
    VALUES (v_prod_id, v_spec_doc)
    ON CONFLICT (product_id) DO UPDATE SET specs = EXCLUDED.specs;

    RETURN v_prod_id;
END;
$$;

-- 4. Per-table BEFORE INSERT trigger functions
CREATE OR REPLACE FUNCTION trg_fn_sync_cpus() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_price numeric(15,2); v_img text;
BEGIN
    IF NEW.product_id IS NULL THEN
        v_price := resolve_vnd_price(NEW.price_vnd, NEW.price_usd, 3990000);
        v_img := CASE WHEN lower(NEW.brand) LIKE '%amd%'
            THEN 'https://images.unsplash.com/photo-1591799264318-7e6ef8ddb7ea?auto=format&fit=crop&w=800&q=85'
            ELSE 'https://images.unsplash.com/photo-1555617981-dac3880eac6e?auto=format&fit=crop&w=800&q=85' END;
        NEW.product_id := upsert_hardware_product(
            'CPU', 'cpu', 'cpu-db', NEW.model_name, NEW.brand, v_price, v_img, 'CPU',
            COALESCE(NEW.series, 'CHÍNH HÃNG'),
            format('Vi xử lý %s (%s), %sC/%sT, Base %sGHz%s, Socket %s, TDP %sW.',
                NEW.model_name, NEW.brand, NEW.total_cores, NEW.threads, NEW.base_clock_ghz,
                CASE WHEN NEW.boost_clock_ghz IS NOT NULL THEN format(' / Boost %sGHz', NEW.boost_clock_ghz) ELSE '' END,
                NEW.socket, NEW.tdp_watts),
            NEW.socket,
            COALESCE(NEW.supported_ram, CASE WHEN upper(NEW.socket) = 'AM5' THEN 'DDR5' WHEN upper(NEW.socket) = 'AM4' THEN 'DDR4' ELSE 'DDR4 / DDR5' END),
            NEW.tdp_watts,
            jsonb_build_array(
                format('%sC / %sT', NEW.total_cores, NEW.threads),
                format('Socket %s', NEW.socket),
                format('Base %sGHz', NEW.base_clock_ghz),
                format('TDP %sW', NEW.tdp_watts)
            )
        );
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION trg_fn_sync_mainboards() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_price numeric(15,2);
BEGIN
    IF NEW.product_id IS NULL THEN
        v_price := resolve_vnd_price(NEW.price_vnd, NEW.price_usd, 3490000);
        NEW.product_id := upsert_hardware_product(
            'Mainboard', 'mainboard', 'mb-db', NEW.model_name, NEW.brand, v_price,
            'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=800&q=85',
            'Mainboard',
            NEW.chipset,
            format('Bo mạch chủ %s chipset %s, Socket %s, Form %s, %s khe %s (tối đa %sGB)%s.',
                NEW.model_name, NEW.chipset, NEW.socket, NEW.form_factor, NEW.ram_slots, NEW.ram_type, NEW.max_ram_gb,
                CASE WHEN NEW.has_wifi THEN ', tích hợp Wi-Fi ' || COALESCE(NEW.wifi_standard, '') ELSE '' END),
            NEW.socket,
            NEW.ram_type,
            NULL,
            jsonb_build_array(
                format('Socket %s', NEW.socket),
                format('Chipset %s', NEW.chipset),
                format('%s (%s khe)', NEW.ram_type, NEW.ram_slots),
                format('Form %s', NEW.form_factor)
            )
        );
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION trg_fn_sync_rams() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_price numeric(15,2);
BEGIN
    IF NEW.product_id IS NULL THEN
        v_price := resolve_vnd_price(NEW.price_vnd, NEW.price_usd, 2190000);
        NEW.product_id := upsert_hardware_product(
            'RAM', 'ram', 'ram-db', NEW.model_name, NEW.brand, v_price,
            'https://images.unsplash.com/photo-1562976540-1502c2145186?auto=format&fit=crop&w=800&q=85',
            'RAM',
            CASE WHEN NEW.has_rgb THEN 'RGB' ELSE NEW.ram_type END,
            format('Bộ nhớ RAM %s dung lượng %sGB (%sx%sGB) %s %sMHz.',
                NEW.model_name, NEW.total_capacity_gb, NEW.stick_count, NEW.capacity_per_stick_gb, NEW.ram_type, NEW.speed_mhz),
            NULL,
            NEW.ram_type,
            NULL,
            jsonb_build_array(
                format('%sGB (%sx%sGB)', NEW.total_capacity_gb, NEW.stick_count, NEW.capacity_per_stick_gb),
                format('Chuẩn %s', NEW.ram_type),
                format('Bus %sMHz', NEW.speed_mhz),
                CASE WHEN NEW.cas_latency IS NOT NULL THEN format('CL%s', NEW.cas_latency) ELSE 'Chính hãng' END
            )
        );
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION trg_fn_sync_gpus() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_price numeric(15,2); v_brand text;
BEGIN
    IF NEW.product_id IS NULL THEN
        v_price := resolve_vnd_price(NEW.price_vnd, NEW.price_usd, 8990000);
        v_brand := COALESCE(NEW.board_partner, NEW.chipset_brand, 'VGA');
        NEW.product_id := upsert_hardware_product(
            'Card màn hình', 'card-man-hinh', 'gpu-db', NEW.model_name, v_brand, v_price,
            'https://images.unsplash.com/photo-1591488320449-011701bb6704?auto=format&fit=crop&w=800&q=85',
            'VGA',
            NEW.chipset,
            format('Card đồ họa %s (%s %s), %sGB %s, TDP %sW, nguồn khuyến nghị %sW.',
                NEW.model_name, v_brand, NEW.chipset, NEW.vram_gb, NEW.vram_type,
                COALESCE(NEW.tdp_watts, 170), COALESCE(NEW.recommended_psu_watts, 550)),
            NULL,
            NULL,
            COALESCE(NEW.tdp_watts, 170),
            jsonb_build_array(
                format('%sGB %s', NEW.vram_gb, NEW.vram_type),
                format('TDP %sW', COALESCE(NEW.tdp_watts, 170)),
                CASE WHEN NEW.length_mm IS NOT NULL THEN format('Dài %smm', NEW.length_mm) ELSE 'PCIe x16' END,
                format('Nguồn %sW', COALESCE(NEW.recommended_psu_watts, 550))
            )
        );
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION trg_fn_sync_ssds() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_price numeric(15,2);
BEGIN
    IF NEW.product_id IS NULL THEN
        v_price := resolve_vnd_price(NEW.price_vnd, NEW.price_usd, 1890000);
        NEW.product_id := upsert_hardware_product(
            'SSD', 'ssd', 'ssd-db', NEW.model_name, NEW.brand, v_price,
            'https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?auto=format&fit=crop&w=800&q=85',
            'SSD',
            COALESCE(NEW.protocol, 'NVMe'),
            format('Ổ cứng SSD %s dung lượng %sGB, chuẩn %s %s, tốc độ đọc %s MB/s.',
                NEW.model_name, NEW.capacity_gb, NEW.form_factor, NEW.interface, COALESCE(NEW.read_speed_mbps, 3500)),
            NULL,
            NULL,
            NULL,
            jsonb_build_array(
                format('%sGB', NEW.capacity_gb),
                NEW.form_factor,
                NEW.interface,
                CASE WHEN NEW.read_speed_mbps IS NOT NULL THEN format('Đọc %s MB/s', NEW.read_speed_mbps) ELSE 'Tốc độ cao' END
            )
        );
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION trg_fn_sync_hdds() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_price numeric(15,2);
BEGIN
    IF NEW.product_id IS NULL THEN
        v_price := resolve_vnd_price(NEW.price_vnd, NEW.price_usd, 1590000);
        NEW.product_id := upsert_hardware_product(
            'SSD', 'ssd', 'hdd-db', NEW.model_name, NEW.brand, v_price,
            'https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?auto=format&fit=crop&w=800&q=85',
            'HDD',
            format('%sTB', NEW.capacity_tb),
            format('Ổ cứng HDD %s dung lượng %sTB, %s RPM, giao tiếp %s.',
                NEW.model_name, NEW.capacity_tb, COALESCE(NEW.rpm, 7200), NEW.interface),
            NULL,
            NULL,
            NULL,
            jsonb_build_array(
                format('%sTB', NEW.capacity_tb),
                format('%s RPM', COALESCE(NEW.rpm, 7200)),
                NEW.interface,
                NEW.form_factor
            )
        );
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION trg_fn_sync_psus() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_price numeric(15,2);
BEGIN
    IF NEW.product_id IS NULL THEN
        v_price := resolve_vnd_price(NEW.price_vnd, NEW.price_usd, 1690000);
        NEW.product_id := upsert_hardware_product(
            'Nguồn', 'nguon', 'psu-db', NEW.model_name, NEW.brand, v_price,
            'https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&w=800&q=85',
            'PSU',
            COALESCE(NEW.efficiency_rating, '80 Plus'),
            format('Nguồn máy tính %s công suất %sW, chuẩn %s, %s.',
                NEW.model_name, NEW.wattage, COALESCE(NEW.efficiency_rating, '80 Plus'), COALESCE(NEW.modular_type, 'ATX')),
            NULL,
            NULL,
            NEW.wattage,
            jsonb_build_array(
                format('%sW', NEW.wattage),
                COALESCE(NEW.efficiency_rating, '80 Plus'),
                COALESCE(NEW.modular_type, 'Non-Modular'),
                COALESCE(NEW.atx_standard, 'ATX')
            )
        );
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION trg_fn_sync_cases() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_price numeric(15,2);
BEGIN
    IF NEW.product_id IS NULL THEN
        v_price := resolve_vnd_price(NEW.price_vnd, NEW.price_usd, 1490000);
        NEW.product_id := upsert_hardware_product(
            'Vỏ Case', 'vo-case', 'case-db', NEW.model_name, NEW.brand, v_price,
            'https://images.unsplash.com/photo-1587202372634-32705e3bf49c?auto=format&fit=crop&w=800&q=85',
            'Case',
            COALESCE(NEW.case_type, 'Mid Tower'),
            format('Vỏ Case %s (%s), hỗ trợ Mainboard %s, VGA dài tối đa %smm.',
                NEW.model_name, COALESCE(NEW.case_type, 'Mid Tower'),
                COALESCE(NEW.supported_mobo_form_factors, 'ATX/M-ATX'), COALESCE(NEW.max_gpu_length_mm, 340)),
            NULL,
            NULL,
            NULL,
            jsonb_build_array(
                COALESCE(NEW.case_type, 'Mid Tower'),
                COALESCE(NEW.supported_mobo_form_factors, 'ATX / M-ATX'),
                format('Max VGA %smm', COALESCE(NEW.max_gpu_length_mm, 340)),
                COALESCE(NEW.color, 'Đen')
            )
        );
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION trg_fn_sync_cpu_coolers() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_price numeric(15,2);
BEGIN
    IF NEW.product_id IS NULL THEN
        v_price := resolve_vnd_price(NEW.price_vnd, NEW.price_usd, 990000);
        NEW.product_id := upsert_hardware_product(
            'Tản nhiệt CPU', 'tan-nhiet-cpu', 'cool-db', NEW.model_name, NEW.brand, v_price,
            'https://images.unsplash.com/photo-1587202372634-32705e3bf49c?auto=format&fit=crop&w=800&q=85',
            'Cooling',
            COALESCE(NEW.cooler_type, 'Air'),
            format('Tản nhiệt CPU %s (%s), hỗ trợ socket %s, TDP tối đa %sW.',
                NEW.model_name, COALESCE(NEW.cooler_type, 'Air'),
                COALESCE(NEW.supported_sockets, 'LGA1700/AM5'), COALESCE(NEW.max_tdp_watts, 220)),
            NEW.supported_sockets,
            NULL,
            NEW.max_tdp_watts,
            jsonb_build_array(
                COALESCE(NEW.cooler_type, 'Air Cooler'),
                format('Max TDP %sW', COALESCE(NEW.max_tdp_watts, 220)),
                COALESCE(NEW.supported_sockets, 'LGA1700 / AM5'),
                CASE WHEN NEW.has_rgb THEN 'ARGB' ELSE 'Hiệu năng cao' END
            )
        );
    END IF;
    RETURN NEW;
END;
$$;

-- 5. Attach BEFORE INSERT triggers to all 9 tables
DROP TRIGGER IF EXISTS trg_sync_cpus ON cpus;
CREATE TRIGGER trg_sync_cpus BEFORE INSERT ON cpus FOR EACH ROW EXECUTE FUNCTION trg_fn_sync_cpus();

DROP TRIGGER IF EXISTS trg_sync_mainboards ON mainboards;
CREATE TRIGGER trg_sync_mainboards BEFORE INSERT ON mainboards FOR EACH ROW EXECUTE FUNCTION trg_fn_sync_mainboards();

DROP TRIGGER IF EXISTS trg_sync_rams ON rams;
CREATE TRIGGER trg_sync_rams BEFORE INSERT ON rams FOR EACH ROW EXECUTE FUNCTION trg_fn_sync_rams();

DROP TRIGGER IF EXISTS trg_sync_gpus ON gpus;
CREATE TRIGGER trg_sync_gpus BEFORE INSERT ON gpus FOR EACH ROW EXECUTE FUNCTION trg_fn_sync_gpus();

DROP TRIGGER IF EXISTS trg_sync_ssds ON ssds;
CREATE TRIGGER trg_sync_ssds BEFORE INSERT ON ssds FOR EACH ROW EXECUTE FUNCTION trg_fn_sync_ssds();

DROP TRIGGER IF EXISTS trg_sync_hdds ON hdds;
CREATE TRIGGER trg_sync_hdds BEFORE INSERT ON hdds FOR EACH ROW EXECUTE FUNCTION trg_fn_sync_hdds();

DROP TRIGGER IF EXISTS trg_sync_psus ON psus;
CREATE TRIGGER trg_sync_psus BEFORE INSERT ON psus FOR EACH ROW EXECUTE FUNCTION trg_fn_sync_psus();

DROP TRIGGER IF EXISTS trg_sync_cases ON cases;
CREATE TRIGGER trg_sync_cases BEFORE INSERT ON cases FOR EACH ROW EXECUTE FUNCTION trg_fn_sync_cases();

DROP TRIGGER IF EXISTS trg_sync_cpu_coolers ON cpu_coolers;
CREATE TRIGGER trg_sync_cpu_coolers BEFORE INSERT ON cpu_coolers FOR EACH ROW EXECUTE FUNCTION trg_fn_sync_cpu_coolers();

-- 6. Sync price & name updates on hardware tables -> products automatically
CREATE OR REPLACE FUNCTION trg_fn_sync_hardware_update() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_price numeric(15,2);
BEGIN
    IF NEW.product_id IS NOT NULL THEN
        v_price := resolve_vnd_price(NEW.price_vnd, NEW.price_usd, NULL);
        UPDATE products
        SET name = COALESCE(NEW.model_name, name),
            price = COALESCE(v_price, price),
            updated_at = NOW()
        WHERE id = NEW.product_id;
    END IF;
    RETURN NEW;
END;
$$;

DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['cpus','mainboards','rams','gpus','ssds','hdds','psus','cases','cpu_coolers']
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_sync_%s_upd ON %I', t, t);
        EXECUTE format('CREATE TRIGGER trg_sync_%s_upd AFTER UPDATE OF model_name, price_usd, price_vnd ON %I FOR EACH ROW EXECUTE FUNCTION trg_fn_sync_hardware_update()', t, t);
    END LOOP;
END $$;

-- Nouveau rôle « sav » : ne voit que l'onglet SAV de l'espace /admin.

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('admin', 'telepro', 'secretaire', 'stockage', 'cee', 'sav'));

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
    CASE
      WHEN NEW.raw_user_meta_data->>'role' IN ('admin', 'telepro', 'secretaire', 'stockage', 'cee', 'sav')
        THEN NEW.raw_user_meta_data->>'role'
      ELSE 'telepro'
    END
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

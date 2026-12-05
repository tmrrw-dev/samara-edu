(() => {
  const api = {
    client: null,
    user: null,
    profile: null,
    mode: 'login',
    async init() {
      const url = window.SAMARA_SUPABASE_URL;
      const key = window.SAMARA_SUPABASE_ANON_KEY;
      if (!window.supabase?.createClient || !url || !key || url.includes('ВСТАВЬ') || key.includes('ВСТАВЬ')) {
        throw new Error('Авторизация ещё не подключена. Заполни supabase-config.js по инструкции в README.');
      }
      this.client = window.supabase.createClient(url, key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
      const { data, error } = await this.client.auth.getSession();
      if (error) throw error;
      this.user = data.session?.user || null;
      if (this.user) await this.ensureProfile();
      this.bindForm();
    },
    bindForm() {
      document.querySelectorAll('[data-auth-mode]').forEach(button => button.addEventListener('click', () => this.setMode(button.dataset.authMode)));
      document.querySelector('#authForm').addEventListener('submit', event => this.submit(event));
    },
    setMode(mode) {
      this.mode = mode;
      document.querySelectorAll('[data-auth-mode]').forEach(button => button.classList.toggle('active', button.dataset.authMode === mode));
      document.querySelector('#authNameWrap').hidden = mode !== 'signup';
      document.querySelector('#authName').required = mode === 'signup';
      document.querySelector('#authTitle').textContent = mode === 'signup' ? 'Создать аккаунт' : 'С возвращением';
      document.querySelector('#authSubtitle').textContent = mode === 'signup' ? 'Зарегистрируйся, чтобы начать обучение.' : 'Войди, чтобы продолжить обучение и увидеть свой прогресс.';
      document.querySelector('#authSubmit').innerHTML = mode === 'signup' ? 'Зарегистрироваться <span>→</span>' : 'Войти <span>→</span>';
      document.querySelector('#authPassword').autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
      document.querySelector('#authError').textContent = '';
    },
    async submit(event) {
      event.preventDefault();
      const errorBox = document.querySelector('#authError');
      const button = document.querySelector('#authSubmit');
      errorBox.textContent = '';
      button.disabled = true;
      try {
        const email = document.querySelector('#authEmail').value.trim().toLowerCase();
        const password = document.querySelector('#authPassword').value;
        if (this.mode === 'signup') {
          const displayName = document.querySelector('#authName').value.trim();
          const { data, error } = await this.client.auth.signUp({
            email, password,
            options: {
  data: { display_name: displayName },
  emailRedirectTo: 'https://tmrrw-dev.github.io/samara-edu/'
}
          });
          if (error) throw error;
          if (data.user && data.session) {
            this.user = data.user;
            await this.ensureProfile(displayName);
            document.querySelector('#authGate').hidden = true;
            window.dispatchEvent(new Event('samara-authenticated'));
          } else {
            errorBox.textContent = 'Аккаунт создан. Подтверди электронную почту по ссылке из письма, затем войди.';
            this.setMode('login');
          }
        } else {
          const { data, error } = await this.client.auth.signInWithPassword({ email, password });
          if (error) throw error;
          this.user = data.user;
          await this.ensureProfile();
          document.querySelector('#authGate').hidden = true;
          window.dispatchEvent(new Event('samara-authenticated'));
        }
      } catch (error) {
        errorBox.textContent = this.friendlyError(error);
      } finally {
        button.disabled = false;
      }
    },
    friendlyError(error) {
      const message = error?.message || 'Неизвестная ошибка';
      if (/Invalid login credentials/i.test(message)) return 'Неверная почта или пароль.';
      if (/already registered/i.test(message)) return 'Этот адрес уже зарегистрирован. Попробуй войти.';
      if (/Password should be at least/i.test(message)) return 'Пароль должен содержать не менее 8 символов.';
      return message;
    },
    async ensureProfile(displayName = '') {
      if (!this.user) return;
      const { data, error } = await this.client.from('profiles').select('*').eq('id', this.user.id).maybeSingle();
      if (error) throw error;
      if (data) {
        this.profile = data;
        return;
      }
      const name = displayName || this.user.user_metadata?.display_name || this.user.email?.split('@')[0] || 'Студент';
      const { data: created, error: createError } = await this.client.from('profiles').insert({
        id: this.user.id, display_name: name, learning_state: null
      }).select().single();
      if (createError) throw createError;
      this.profile = created;
    },
    async updateProfile(values) {
      if (!this.user) throw new Error('Сначала войди в аккаунт.');
      const { data, error } = await this.client.from('profiles').update({
        display_name: values.display_name,
        group_name: values.group_name,
        bio: values.bio,
        updated_at: new Date().toISOString()
      }).eq('id', this.user.id).select().single();
      if (error) throw error;
      this.profile = data;
      return data;
    },
    async loadLearningState() {
      if (!this.user) return null;
      const { data, error } = await this.client.from('profiles').select('learning_state').eq('id', this.user.id).single();
      if (error) throw error;
      return data.learning_state;
    },
    async saveLearningState(state) {
      if (!this.user || !this.client) return;
      const { error } = await this.client.from('profiles').update({
        learning_state: state,
        updated_at: new Date().toISOString()
      }).eq('id', this.user.id);
      if (error) console.error('SAMARA EDU: не удалось сохранить прогресс', error.message);
    },
    async signOut() {
      if (!this.client) return;
      const { error } = await this.client.auth.signOut();
      if (error) throw error;
      this.user = null;
      this.profile = null;
    }
  };
  window.SamaraAuth = api;
})();

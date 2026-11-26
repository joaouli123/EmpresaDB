
import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Database, Mail, Lock, User as UserIcon, Eye, EyeOff, CheckCircle, AlertCircle, Phone, CreditCard } from 'lucide-react';
import { api } from '../services/api';
import './Login.css';

const Login = () => {
  const [searchParams] = useSearchParams();
  const planParam = searchParams.get('plan');
  const [isLogin, setIsLogin] = useState(planParam !== 'free');
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    phone: '',
    cpf: '',
    password: '',
    confirmPassword: '',
    hp: '',
  });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [resetMessage, setResetMessage] = useState('');
  const [validations, setValidations] = useState({
    username: { valid: null, message: '' },
    email: { valid: null, message: '' },
    phone: { valid: null, message: '' },
    cpf: { valid: null, message: '' },
    password: { valid: null, message: '' },
    confirmPassword: { valid: null, message: '' },
  });
  const { login } = useAuth();
  const navigate = useNavigate();
  const activatedParam = searchParams.get('activated');

  // reCAPTCHA v3 state
  const [recaptchaToken, setRecaptchaToken] = useState('');
  const recaptchaLoadPromiseRef = useRef(null);
  const recaptchaSiteKeyRef = useRef('');

  useEffect(() => {
    if (activatedParam === 'true') {
      setSuccess('Conta ativada com sucesso! Faça login para continuar.');
      setIsLogin(true);
    }
  }, [activatedParam]);

  const getRecaptchaSiteKey = async () => {
    if (recaptchaSiteKeyRef.current) {
      return recaptchaSiteKeyRef.current;
    }

    try {
      const response = await fetch('/api/runtime-config', {
        method: 'GET',
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`Falha ao carregar config em runtime (${response.status})`);
      }

      // O backend é a fonte da verdade: chave vazia = reCAPTCHA desligado (RECAPTCHA_ENABLED=false).
      const config = await response.json();
      recaptchaSiteKeyRef.current = (config?.recaptchaSiteKey || '').trim();
      return recaptchaSiteKeyRef.current;
    } catch (error) {
      console.warn('[reCAPTCHA] runtime config load failed:', error?.message || error);
      return '';
    }
  };

  const ensureRecaptchaReady = async () => {
    const siteKey = await getRecaptchaSiteKey();

    if (!siteKey) {
      throw new Error('reCAPTCHA não configurado no frontend');
    }

    if (typeof window === 'undefined') {
      throw new Error('Janela indisponível para carregar reCAPTCHA');
    }

    if (window.grecaptcha?.enterprise?.execute) {
      return siteKey;
    }

    if (!recaptchaLoadPromiseRef.current) {
      recaptchaLoadPromiseRef.current = new Promise((resolve, reject) => {
        const existingScript = document.querySelector(`script[src="https://www.google.com/recaptcha/enterprise.js?render=${siteKey}"]`);

        if (existingScript) {
          const waitForGrecaptcha = () => {
            if (window.grecaptcha?.enterprise?.execute) {
              resolve(siteKey);
              return;
            }
            window.setTimeout(waitForGrecaptcha, 150);
          };

          waitForGrecaptcha();
          return;
        }

        const script = document.createElement('script');
        script.src = `https://www.google.com/recaptcha/enterprise.js?render=${siteKey}`;
        script.async = true;
        script.defer = true;
        script.onload = () => {
          const waitForGrecaptcha = () => {
            if (window.grecaptcha?.enterprise?.execute) {
              resolve(siteKey);
              return;
            }
            window.setTimeout(waitForGrecaptcha, 150);
          };

          waitForGrecaptcha();
        };
        script.onerror = () => {
          recaptchaLoadPromiseRef.current = null;
          reject(new Error('Falha ao carregar script do reCAPTCHA'));
        };
        document.body.appendChild(script);
      });
    }

    return recaptchaLoadPromiseRef.current;
  };

  // Load Google reCAPTCHA script once
  useEffect(() => {
    if (typeof window === 'undefined') return;
    getRecaptchaSiteKey().then((siteKey) => {
      if (!siteKey) return; // reCAPTCHA desligado
      ensureRecaptchaReady().catch((error) => {
        console.warn('[reCAPTCHA] preload failed:', error?.message || error);
      });
    });

    return () => {
      // keep script (other pages may use it)
    };
  }, []);

  // Execute reCAPTCHA v3 for a given action ('register' | 'login')
  const executeRecaptcha = (action = 'register') => {
    return new Promise((resolve) => {
      try {
        let resolved = false;

        ensureRecaptchaReady().then((siteKey) => {
          window.grecaptcha.enterprise.ready(() => {
            window.grecaptcha.enterprise.execute(siteKey, { action }).then((token) => {
              if (resolved) return;
              resolved = true;
              setRecaptchaToken(token);
              resolve(token || '');
            }).catch((err) => {
              console.warn('[reCAPTCHA] execute failed', err);
              if (!resolved) {
                resolved = true;
                resolve('');
              }
            });
          });
        }).catch((err) => {
          console.warn('[reCAPTCHA] unavailable', err);
          if (!resolved) {
            resolved = true;
            resolve('');
          }
        });

        // fallback timeout
        setTimeout(() => {
          if (!resolved) {
            resolved = true;
            resolve('');
          }
        }, 8000);
      } catch (e) {
        resolve('');
      }
    });
  };

  // Validações em tempo real
  useEffect(() => {
    if (!isLogin) {
      validateField('username', formData.username);
      validateField('email', formData.email);
      validateField('phone', formData.phone);
      validateField('cpf', formData.cpf);
      validateField('password', formData.password);
      if (formData.confirmPassword) {
        validateField('confirmPassword', formData.confirmPassword);
      }
    }
  }, [formData, isLogin]);

  const formatPhone = (value) => {
    const numbers = value.replace(/\D/g, '');
    if (numbers.length <= 10) {
      return numbers.replace(/(\d{2})(\d{4})(\d{0,4})/, '($1) $2-$3');
    }
    return numbers.replace(/(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3');
  };

  const formatCPF = (value) => {
    const numbers = value.replace(/\D/g, '');
    return numbers.replace(/(\d{3})(\d{3})(\d{3})(\d{0,2})/, '$1.$2.$3-$4');
  };

  const validateCPF = (cpf) => {
    const numbers = cpf.replace(/\D/g, '');
    if (numbers.length !== 11) return false;
    
    // Verifica se todos os dígitos são iguais
    if (/^(\d)\1{10}$/.test(numbers)) return false;
    
    // Validação do primeiro dígito verificador
    let sum = 0;
    for (let i = 0; i < 9; i++) {
      sum += parseInt(numbers.charAt(i)) * (10 - i);
    }
    let digit = 11 - (sum % 11);
    if (digit >= 10) digit = 0;
    if (digit !== parseInt(numbers.charAt(9))) return false;
    
    // Validação do segundo dígito verificador
    sum = 0;
    for (let i = 0; i < 10; i++) {
      sum += parseInt(numbers.charAt(i)) * (11 - i);
    }
    digit = 11 - (sum % 11);
    if (digit >= 10) digit = 0;
    if (digit !== parseInt(numbers.charAt(10))) return false;
    
    return true;
  };

  const validateField = (field, value) => {
    const newValidations = { ...validations };

    switch (field) {
      case 'username':
        if (!value) {
          newValidations.username = { valid: null, message: '' };
        } else if (value.length < 3) {
          newValidations.username = { valid: false, message: 'Mínimo 3 caracteres' };
        } else if (!/^[a-zA-Z0-9_]+$/.test(value)) {
          newValidations.username = { valid: false, message: 'Apenas letras, números e _' };
        } else {
          newValidations.username = { valid: true, message: 'Username válido' };
        }
        break;

      case 'email':
        if (!value) {
          newValidations.email = { valid: null, message: '' };
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
          newValidations.email = { valid: false, message: 'Email inválido' };
        } else {
          newValidations.email = { valid: true, message: 'Email válido' };
        }
        break;

      case 'phone':
        const phoneNumbers = value.replace(/\D/g, '');
        if (!value) {
          newValidations.phone = { valid: null, message: '' };
        } else if (phoneNumbers.length < 10) {
          newValidations.phone = { valid: false, message: 'Telefone incompleto' };
        } else if (phoneNumbers.length > 11) {
          newValidations.phone = { valid: false, message: 'Telefone inválido' };
        } else {
          newValidations.phone = { valid: true, message: 'Telefone válido' };
        }
        break;

      case 'cpf':
        if (!value) {
          newValidations.cpf = { valid: null, message: '' };
        } else if (!validateCPF(value)) {
          newValidations.cpf = { valid: false, message: 'CPF inválido' };
        } else {
          newValidations.cpf = { valid: true, message: 'CPF válido' };
        }
        break;

      case 'password':
        if (!value) {
          newValidations.password = { valid: null, message: '' };
        } else if (value.length < 6) {
          newValidations.password = { valid: false, message: 'Mínimo 6 caracteres' };
        } else if (!/(?=.*[a-zA-Z])(?=.*[0-9])/.test(value)) {
          newValidations.password = { valid: false, message: 'Precisa de letras e números' };
        } else {
          newValidations.password = { valid: true, message: 'Senha forte' };
        }
        break;

      case 'confirmPassword':
        if (!value) {
          newValidations.confirmPassword = { valid: null, message: '' };
        } else if (value !== formData.password) {
          newValidations.confirmPassword = { valid: false, message: 'Senhas não coincidem' };
        } else {
          newValidations.confirmPassword = { valid: true, message: 'Senhas coincidem' };
        }
        break;
    }

    setValidations(newValidations);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      if (isLogin) {
        // LOGIN - execute reCAPTCHA v3 with action 'login'
        const recaptchaOn = !!(await getRecaptchaSiteKey());
        const loginRecaptchaToken = recaptchaOn ? await executeRecaptcha('login') : '';
        if (recaptchaOn && !loginRecaptchaToken) {
          setError('Falha ao validar reCAPTCHA. Atualize a página e tente novamente.');
          return;
        }
        const result = await login({ username: formData.username, password: formData.password, recaptcha_token: loginRecaptchaToken });
        
        if (result.success) {
          if (planParam && planParam !== 'free') {
            const planIds = {
              'start': 2,
              'growth': 3,
              'pro': 4
            };
            
            const planId = planIds[planParam];
            
            if (planId) {
              try {
                const checkoutResponse = await api.post('/stripe/create-checkout-session', {
                  plan_id: planId,
                  success_url: `${window.location.origin}/subscription?success=true`,
                  cancel_url: `${window.location.origin}/home#pricing`
                });
                
                if (checkoutResponse.data.url) {
                  window.location.href = checkoutResponse.data.url;
                  return;
                }
              } catch (checkoutError) {
                console.error('Erro ao criar checkout:', checkoutError);
                setError('Erro ao iniciar pagamento. Redirecionando para dashboard...');
                setTimeout(() => navigate('/dashboard'), 2000);
                return;
              }
            }
          }
          
          navigate('/dashboard');
        } else {
          setError(result.error);
        }
      } else {
        // REGISTRO - validar todos os campos forçadamente antes de enviar
        const newValidations = { ...validations };
        const errors = [];
        
        // Validar username
        if (!formData.username) {
          newValidations.username = { valid: false, message: 'Campo obrigatório' };
          errors.push('Nome de usuário');
        } else if (validations.username.valid === false) {
          errors.push('Nome de usuário');
        }
        
        // Validar email
        if (!formData.email) {
          newValidations.email = { valid: false, message: 'Campo obrigatório' };
          errors.push('Email');
        } else if (validations.email.valid === false) {
          errors.push('Email');
        }
        
        // Validar telefone
        if (!formData.phone) {
          newValidations.phone = { valid: false, message: 'Campo obrigatório' };
          errors.push('Telefone');
        } else if (validations.phone.valid === false) {
          errors.push('Telefone');
        }
        
        // Validar CPF
        if (!formData.cpf) {
          newValidations.cpf = { valid: false, message: 'Campo obrigatório' };
          errors.push('CPF');
        } else if (validations.cpf.valid === false) {
          errors.push('CPF');
        }
        
        // Validar senha
        if (!formData.password) {
          newValidations.password = { valid: false, message: 'Campo obrigatório' };
          errors.push('Senha');
        } else if (validations.password.valid === false) {
          errors.push('Senha');
        }
        
        // Validar confirmação de senha
        if (!formData.confirmPassword) {
          newValidations.confirmPassword = { valid: false, message: 'Campo obrigatório' };
          errors.push('Confirmação de senha');
        } else if (validations.confirmPassword.valid === false) {
          errors.push('Confirmação de senha');
        }
        
        // Atualizar validações para mostrar bordas vermelhas
        setValidations(newValidations);
        
        if (errors.length > 0) {
          setError(`Por favor, corrija os seguintes campos: ${errors.join(', ')}`);
          setLoading(false);
          return;
        }

        try {
          // execute reCAPTCHA v3 with action 'register' and get token
          const recaptchaOn = !!(await getRecaptchaSiteKey());
          const token = recaptchaOn ? await executeRecaptcha('register') : '';
          if (recaptchaOn && !token) {
            setError('Falha ao validar reCAPTCHA. Atualize a página e tente novamente.');
            return;
          }

          const response = await api.post('/auth/register', {
            username: formData.username,
            email: formData.email,
            phone: formData.phone.replace(/\D/g, ''),
            cpf: formData.cpf.replace(/\D/g, ''),
            password: formData.password,
            recaptcha_token: token,
            hp: formData.hp
          });
          
          if (response.data.message && response.data.email) {
            setSuccess(`✅ Conta criada com sucesso! Enviamos um email para ${response.data.email} com o link de ativação. Verifique sua caixa de entrada (e spam).`);
            setIsLogin(true);
            setFormData({
              username: '',
              email: '',
              phone: '',
              cpf: '',
              password: '',
              confirmPassword: '',
              hp: '',
            });
            setValidations({
              username: { valid: null, message: '' },
              email: { valid: null, message: '' },
              phone: { valid: null, message: '' },
              cpf: { valid: null, message: '' },
              password: { valid: null, message: '' },
              confirmPassword: { valid: null, message: '' },
            });
          }
        } catch (registerError) {
          if (registerError.response?.data?.detail) {
            setError(registerError.response.data.detail);
          } else {
            setError('Erro ao criar conta. Tente novamente.');
          }
        }
      }
    } catch (err) {
      setError('Ocorreu um erro. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e) => {
    let value = e.target.value;
    
    // Formatar telefone e CPF em tempo real
    if (e.target.name === 'phone') {
      value = formatPhone(value);
    } else if (e.target.name === 'cpf') {
      value = formatCPF(value);
    }
    
    setFormData({ ...formData, [e.target.name]: value });
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setResetLoading(true);
    setResetMessage('');

    try {
      await api.post('/auth/forgot-password', { email: resetEmail });
      setResetMessage('✅ Se o email estiver cadastrado, você receberá instruções para redefinir sua senha.');
      setResetEmail('');
    } catch (err) {
      setResetMessage('❌ Erro ao solicitar redefinição de senha. Tente novamente.');
    } finally {
      setResetLoading(false);
    }
  };

  const planNames = {
    'free': 'Free',
    'start': 'Start',
    'growth': 'Growth',
    'pro': 'Pro'
  };

  const getInputClassName = (field) => {
    if (!isLogin && validations[field]) {
      if (validations[field].valid === true) return 'input-valid';
      if (validations[field].valid === false) return 'input-invalid';
    }
    return '';
  };

  return (
    <div className="auth-split">
      <aside className="auth-brand">
        <div className="auth-brand-inner">
          <div className="auth-logo">
            <Database size={32} />
            <span>DB Empresas</span>
          </div>
          <h1 className="auth-brand-title">A base completa de empresas do Brasil</h1>
          <p className="auth-brand-sub">
            Consulta de CNPJ, sócios e Simples Nacional com dados oficiais da Receita Federal — pelo painel ou pela API.
          </p>
          <ul className="auth-features">
            <li><CheckCircle size={18} /> 66 milhões de empresas</li>
            <li><CheckCircle size={18} /> 69 milhões de estabelecimentos</li>
            <li><CheckCircle size={18} /> API REST com sua própria chave</li>
            <li><CheckCircle size={18} /> Atualização mensal automática</li>
          </ul>
          <div className="auth-stats">
            <div><strong>66M+</strong><span>empresas</span></div>
            <div><strong>27M+</strong><span>sócios</span></div>
            <div><strong>99.9%</strong><span>disponibilidade</span></div>
          </div>
        </div>
      </aside>

      <main className="auth-panel">
        <div className="auth-form-wrap">
          <div className="auth-logo auth-logo-mobile">
            <Database size={28} />
            <span>DB Empresas</span>
          </div>

          {!showResetPassword && (
            <div className="auth-tabs">
              <button type="button" className={isLogin ? 'active' : ''} onClick={() => { setIsLogin(true); setError(''); setSuccess(''); }}>
                Entrar
              </button>
              <button type="button" className={!isLogin ? 'active' : ''} onClick={() => { setIsLogin(false); setError(''); setSuccess(''); }}>
                Criar conta
              </button>
            </div>
          )}

          <div className="auth-head">
            <h2>{showResetPassword ? 'Recuperar senha' : isLogin ? 'Bem-vindo de volta' : 'Crie sua conta'}</h2>
            <p>{showResetPassword ? 'Enviaremos um link para redefinir sua senha.' : isLogin ? 'Entre para acessar seu painel.' : 'Comece grátis em segundos.'}</p>
          </div>

          {planParam && (
          <div className="plan-banner">
            {planParam === 'free' 
              ? '🎉 Plano Free selecionado - Comece grátis agora!'
              : `✨ Plano ${planNames[planParam]} selecionado - Faça login para continuar o pagamento`
            }
          </div>
        )}

        {showResetPassword ? (
          <form onSubmit={handleResetPassword} className="login-form">
            <p style={{color: 'var(--gray)', marginBottom: '20px', textAlign: 'center'}}>
              Digite seu email para receber instruções de redefinição de senha.
            </p>

            {resetMessage && (
              <div className={`message ${resetMessage.includes('❌') ? 'error-message' : 'success-message'}`}>
                <span>{resetMessage}</span>
              </div>
            )}

            <div className="form-group">
              <div className="input-with-icon">
                <Mail size={18} />
                <input
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  required
                  placeholder="Seu e-mail cadastrado"
                  autoComplete="email"
                />
              </div>
            </div>

            <button type="submit" className="btn-primary" disabled={resetLoading}>
              {resetLoading ? (
                <>
                  <span className="spinner"></span>
                  Enviando...
                </>
              ) : (
                'Enviar Link de Redefinição'
              )}
            </button>

            <div className="toggle-mode">
              <p>
                Lembrou da senha?{' '}
                <a href="#" onClick={(e) => {
                  e.preventDefault();
                  setShowResetPassword(false);
                  setResetMessage('');
                  setResetEmail('');
                }}>
                  Voltar para Login
                </a>
              </p>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="login-form">
            {error && (
              <div className="message error-message">
                <AlertCircle size={20} />
                <span>{error}</span>
              </div>
            )}
            {success && (
              <div className="message success-message">
                <CheckCircle size={20} />
                <span>{success}</span>
              </div>
            )}

            <div className="form-group">
              <div className={`input-with-icon ${getInputClassName('username')}`}>
                <UserIcon size={18} />
                <input
                  type="text"
                  name="username"
                  value={formData.username}
                  onChange={handleChange}
                  required
                  placeholder={isLogin ? "Usuário ou E-mail" : "Nome de Usuário"}
                  autoComplete="username"
                />
                {!isLogin && validations.username.valid === true && <CheckCircle size={18} className="icon-success" />}
                {!isLogin && validations.username.valid === false && <AlertCircle size={18} className="icon-error" />}
              </div>
              {!isLogin && validations.username.message && (
                <small className={validations.username.valid ? 'text-success' : 'text-error'}>
                  {validations.username.message}
                </small>
              )}
            </div>

            {!isLogin && (
              <>
                {/* Honeypot hidden field to trap basic bots */}
                <input
                  type="text"
                  name="hp"
                  value={formData.hp}
                  onChange={handleChange}
                  style={{ display: 'none' }}
                  autoComplete="off"
                  tabIndex={-1}
                />
                <div className="form-group">
                  <div className={`input-with-icon ${getInputClassName('email')}`}>
                    <Mail size={18} />
                    <input
                      type="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      required
                      placeholder="E-mail"
                      autoComplete="email"
                    />
                    {validations.email.valid === true && <CheckCircle size={18} className="icon-success" />}
                    {validations.email.valid === false && <AlertCircle size={18} className="icon-error" />}
                  </div>
                  {validations.email.message && (
                    <small className={validations.email.valid ? 'text-success' : 'text-error'}>
                      {validations.email.message}
                    </small>
                  )}
                </div>

                <div className="form-group">
                  <div className={`input-with-icon ${getInputClassName('phone')}`}>
                    <Phone size={18} />
                    <input
                      type="tel"
                      name="phone"
                      value={formData.phone}
                      onChange={handleChange}
                      required
                      placeholder="Telefone (11) 98765-4321"
                      autoComplete="tel"
                      maxLength={15}
                    />
                    {validations.phone.valid === true && <CheckCircle size={18} className="icon-success" />}
                    {validations.phone.valid === false && <AlertCircle size={18} className="icon-error" />}
                  </div>
                  {validations.phone.message && (
                    <small className={validations.phone.valid ? 'text-success' : 'text-error'}>
                      {validations.phone.message}
                    </small>
                  )}
                </div>

                <div className="form-group">
                  <div className={`input-with-icon ${getInputClassName('cpf')}`}>
                    <CreditCard size={18} />
                    <input
                      type="text"
                      name="cpf"
                      value={formData.cpf}
                      onChange={handleChange}
                      required
                      placeholder="CPF 000.000.000-00"
                      autoComplete="off"
                      maxLength={14}
                    />
                    {validations.cpf.valid === true && <CheckCircle size={18} className="icon-success" />}
                    {validations.cpf.valid === false && <AlertCircle size={18} className="icon-error" />}
                  </div>
                  {validations.cpf.message && (
                    <small className={validations.cpf.valid ? 'text-success' : 'text-error'}>
                      {validations.cpf.message}
                    </small>
                  )}
                </div>
              </>
            )}

            <div className="form-group">
              <div className={`input-with-icon ${getInputClassName('password')}`}>
                <Lock size={18} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  required
                  placeholder={isLogin ? "Senha" : "Senha (mínimo 6 caracteres)"}
                  autoComplete={isLogin ? 'current-password' : 'new-password'}
                />
                <button
                  type="button"
                  className="toggle-password"
                  onClick={() => setShowPassword(!showPassword)}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {!isLogin && validations.password.message && (
                <small className={validations.password.valid ? 'text-success' : 'text-error'}>
                  {validations.password.message}
                </small>
              )}
            </div>

            {!isLogin && (
              <div className="form-group">
                <div className={`input-with-icon ${getInputClassName('confirmPassword')}`}>
                  <Lock size={18} />
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    name="confirmPassword"
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    required
                    placeholder="Confirmar Senha"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="toggle-password"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    tabIndex={-1}
                  >
                    {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                  {validations.confirmPassword.valid === true && <CheckCircle size={18} className="icon-success" />}
                  {validations.confirmPassword.valid === false && <AlertCircle size={18} className="icon-error" />}
                </div>
                {validations.confirmPassword.message && (
                  <small className={validations.confirmPassword.valid ? 'text-success' : 'text-error'}>
                    {validations.confirmPassword.message}
                  </small>
                )}
              </div>
            )}

            {isLogin && !showResetPassword && (
              <div className="forgot-password-link">
                <a href="#" onClick={(e) => {
                  e.preventDefault();
                  setShowResetPassword(true);
                  setError('');
                  setSuccess('');
                  setResetMessage('');
                }}>
                  Esqueceu sua senha?
                </a>
              </div>
            )}

            <div id="recaptcha-container" style={{display: 'none'}}></div>
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? (
                <>
                  <span className="spinner"></span>
                  {isLogin ? 'Entrando...' : 'Criando conta...'}
                </>
              ) : (
                isLogin ? 'Entrar' : 'Cadastrar'
              )}
            </button>

          </form>
        )}
        </div>
      </main>
    </div>
  );
};

export default Login;

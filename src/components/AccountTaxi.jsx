import React, { useState } from "react";

const API_URL = "https://api.nor8yun.am";

const COUNTRIES = [
  { code: "+374", label: "🇦🇲 +374", name: "Армении", length: 8, placeholder: "91 00 00 00" },
  { code: "+995", label: "🇬🇪 +995", name: "Грузии", length: 9, placeholder: "555 00 00 00" },
  { code: "+7", label: "🇷🇺 +7", name: "России", length: 10, placeholder: "916 000 00 00" },
];

function CountryFlag({ code }) {
  if (code === "+374") {
    return (
      <svg className="w-5 h-3.5 rounded-[2px] shrink-0 shadow-xs" viewBox="0 0 3 2">
        <rect width="3" height="2" fill="#F2A800" />
        <rect width="3" height="1.333" fill="#0033A0" />
        <rect width="3" height="0.666" fill="#D90012" />
      </svg>
    );
  }
  if (code === "+995") {
    return (
      <svg className="w-5 h-3.5 rounded-[2px] shrink-0 shadow-xs border border-gray-200" viewBox="0 0 30 20">
        <rect width="30" height="20" fill="#fff" />
        <path d="M13 0h4v20h-4zM0 8h30v4H0z" fill="#FF0000" />
        <path d="M5.5 2.5h2v4h-2zM4.5 3.5h4v2h-4zM22.5 2.5h2v4h-2zM21.5 3.5h4v2h-4zM5.5 13.5h2v4h-2zM4.5 14.5h4v2h-4zM22.5 13.5h2v4h-2zM21.5 14.5h4v2h-4z" fill="#FF0000" />
      </svg>
    );
  }
  return (
    <svg className="w-5 h-3.5 rounded-[2px] shrink-0 shadow-xs border border-gray-200" viewBox="0 0 3 2">
      <rect width="3" height="2" fill="#D52B1E" />
      <rect width="3" height="1.333" fill="#0039A6" />
      <rect width="3" height="0.666" fill="#fff" />
    </svg>
  );
}




export default function AccountTaxi({ onClose, onSuccess }) {
  const [mode, setMode] = useState("choose");

  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [countryCode, setCountryCode] = useState("+374");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [repeatPassword, setRepeatPassword] = useState("");

  const [error, setError] = useState("");
  const [telegramLink, setTelegramLink] = useState("");
  const [registerMessage, setRegisterMessage] = useState("");
  const [loading, setLoading] = useState(false);
  
  const currentCountry = COUNTRIES.find((c) => c.code === countryCode) || COUNTRIES[0];

  const handlePhoneChange = (e) => {
    let digitsOnly = e.target.value.replace(/\D/g, "");
    if (digitsOnly.startsWith("0")) {
      digitsOnly = digitsOnly.slice(1);
    }
    if (digitsOnly.length > currentCountry.length) {
      digitsOnly = digitsOnly.slice(0, currentCountry.length);
    }
    setPhone(digitsOnly);
  };

  const selectCountry = (newCode) => {
    setCountryCode(newCode);
    setDropdownOpen(false);
    const targetCountry = COUNTRIES.find((c) => c.code === newCode);
    if (targetCountry && phone.length > targetCountry.length) {
      setPhone(phone.slice(0, targetCountry.length));
    }
  };

  const handleRegister = async (event) => {
  event.preventDefault();
  setError("");
  setRegisterMessage("");
  setTelegramLink("");

  if (!phone || !password || !repeatPassword) {
    setError("Заполните все поля.");
    return;
  }
  
  if (phone.length !== currentCountry.length) {
  setError(`Номер для ${currentCountry.name} должен содержать ровно ${currentCountry.length} цифр.`);
  return;
  }

   
  if (password !== repeatPassword) {
    setError("Пароли не совпадают.");
    return;
  }

  if (password.length < 8) {
    setError("Пароль должен содержать минимум 8 символов.");
    return;
  }

    if (password.length < 8) {
    setError("Пароль должен содержать минимум 8 символов.");
    return;
  }

  const fullPhone = `${countryCode}${phone}`; // <-- ВСТАВИТЬ СЮДА

  try {
    setLoading(true);

    const response = await fetch(`${API_URL}/driver/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        phone: fullPhone,
        password,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Ошибка регистрации");
    }

    setTelegramLink(data.telegram_link);

    setRegisterMessage(
      "Регистрация начата. Откройте Telegram и подтвердите свой номер телефона."
    );

  } catch (error) {
    setError(error.message || "Не удалось подключиться к серверу.");
  } finally {
    setLoading(false);
  }
};

const handleLogin = async (event) => {
  event.preventDefault();
  setError("");

  if (!phone || !password) {
    setError("Введите номер телефона и пароль.");
    return;
  }


  if (phone.length !== currentCountry.length) {
      setError(`Введите корректный номер (${currentCountry.length} цифр).`);
      return;
  }

  const fullPhone = `${countryCode}${phone}`;

    try {
      setLoading(true);

      const response = await fetch(`${API_URL}/driver/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          phone: fullPhone,
          password,
        }),
      });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Ошибка входа");
    }

    localStorage.setItem("driverToken", data.token);

    onSuccess();

  } catch (error) {
    setError(error.message || "Не удалось подключиться к серверу.");
  } finally {
    setLoading(false);
  }
};

        return (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/15 backdrop-blur-sm p-3 overflow-y-auto">
              <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl p-4 sm:p-6 md:p-8 max-h-[92vh] overflow-y-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="absolute top-3 right-3 w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 transition text-lg flex items-center justify-center"
                >
                  ×
                </button>

                {mode === "choose" && (
                  <div className="text-center">
                    <div className="text-5xl mb-4 font-black text-blue-900 drop-shadow-[0_3px_2px_rgba(0,0,0,0.25)]">
          T8
        </div>

            <h2 className="text-2xl md:text-3xl font-bold mb-2">
              Добро пожаловать
            </h2>

            <p className="text-gray-500 mb-7">
              Войдите или зарегистрируйтесь
            </p>

            <div className="flex flex-col gap-3">
              <button
                onClick={() => {
                  setMode("login");
                  setError("");
                }}
                className="w-full py-4 bg-black text-white rounded-2xl font-bold hover:bg-gray-800 transition"
              >
                Войти
              </button>

              <button
                onClick={() => {
                  setMode("register");
                  setError("");
                }}
                className="w-full py-4 bg-gray-100 text-gray-900 rounded-2xl font-bold hover:bg-gray-200 transition"
              >
                Зарегистрироваться
              </button>
            </div>
          </div>
        )}

        {mode === "login" && (
          <form onSubmit={handleLogin}>
            <button
              type="button"
              onClick={() => {
                setMode("choose");
                setError("");
              }}
              className="text-sm text-gray-500 hover:text-black mb-5"
            >
              ← Назад
            </button>

            <h2 className="text-2xl md:text-3xl font-bold mb-2">
              Вход
            </h2>

            <p className="text-gray-500 mb-6">
              Введите данные аккаунта
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-semibold mb-2">
                  Номер телефона
                </label>

                <div className="flex gap-2">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setDropdownOpen(!dropdownOpen)}
                      className="h-full px-3 py-3 bg-gray-100 hover:bg-gray-200 rounded-2xl font-semibold text-sm flex items-center gap-1.5 outline-none focus:ring-2 focus:ring-blue-500 transition"
                    >
                      <CountryFlag code={currentCountry.code} />
                      <span>{currentCountry.code}</span>
                      <span className="text-[10px] text-gray-500">▼</span>
                    </button>

                    {dropdownOpen && (
                      <div className="absolute left-0 top-full mt-1.5 w-32 bg-white border border-gray-100 rounded-2xl shadow-lg py-1 z-20">
                        {COUNTRIES.map((c) => (
                          <button
                            key={c.code}
                            type="button"
                            onClick={() => selectCountry(c.code)}
                            className="w-full px-3 py-2 text-left text-sm font-semibold hover:bg-gray-100 flex items-center gap-2 transition"
                          >
                            <CountryFlag code={c.code} />
                            <span>{c.code}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>


                  <input
                    type="tel"
                    inputMode="numeric"
                    value={phone}
                    onChange={handlePhoneChange}
                    placeholder={currentCountry.placeholder}
                    className="w-full px-4 py-3 bg-gray-100 rounded-2xl outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

              </div>

              <div>
                <label className="block text-sm font-semibold mb-2">
                  Пароль
                </label>

                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Введите пароль"
                  className="w-full px-4 py-4 bg-gray-100 rounded-2xl outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {error && (
              <p className="mt-4 text-sm font-semibold text-red-500">
                {error}
              </p>
            )}


<button
  type="submit"
  disabled={loading}
  className="w-full mt-6 py-4 bg-black text-white rounded-2xl font-bold text-lg hover:bg-gray-800 transition disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center gap-3"
>
  {loading ? (
    <>
      <svg
        className="w-5 h-5 animate-spin"
        viewBox="0 0 24 24"
        fill="none"
      >
        <circle
          className="opacity-25"
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeWidth="4"
        />
        <path
          className="opacity-75"
          fill="currentColor"
          d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
        />
      </svg>
      <span>Проверяем пароль...</span>
    </>
  ) : (
    "Войти"
  )}
      </button>

      {loading && (
        <div className="mt-3 flex items-start gap-2 text-gray-500 text-xs leading-relaxed">
          <svg
            className="w-4 h-4 shrink-0 mt-0.5 text-blue-600"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z" />
            <path d="m9 12 2 2 4-4" />
          </svg>
          <span>
            Вход может занять несколько секунд.
            Это связано с дополнительной проверкой безопасности
            вашего пароля.
          </span>
        </div>
      )}

          </form>
        )}

        {mode === "register" && (
          <form onSubmit={handleRegister}>
            <button
              type="button"
              onClick={() => {
                setMode("choose");
                setError("");
              }}
              className="text-sm text-gray-500 hover:text-black mb-5"
            >
              ← Назад
            </button>

            <h2 className="text-2xl md:text-3xl font-bold mb-2">
              Регистрация
            </h2>

            <p className="text-gray-500 mb-6">
              Создайте новый аккаунт
            </p>

         {!telegramLink && (
            <div className="space-y-4">

              <div>
                <label className="block text-sm font-semibold mb-1.5">
                  Номер телефона ({phone.length}/{currentCountry.length})
                </label>

                <div className="flex gap-2">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setDropdownOpen(!dropdownOpen)}
                      className="h-full px-3 py-3 bg-gray-100 hover:bg-gray-200 rounded-2xl font-semibold text-sm flex items-center gap-1.5 outline-none focus:ring-2 focus:ring-blue-500 transition"
                    >
                      <CountryFlag code={currentCountry.code} />
                      <span>{currentCountry.code}</span>
                      <span className="text-[10px] text-gray-500">▼</span>
                    </button>

                    {dropdownOpen && (
                      <div className="absolute left-0 top-full mt-1.5 w-32 bg-white border border-gray-100 rounded-2xl shadow-lg py-1 z-20">
                        {COUNTRIES.map((c) => (
                          <button
                            key={c.code}
                            type="button"
                            onClick={() => selectCountry(c.code)}
                            className="w-full px-3 py-2 text-left text-sm font-semibold hover:bg-gray-100 flex items-center gap-2 transition"
                          >
                            <CountryFlag code={c.code} />
                            <span>{c.code}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>


                  <input
                    type="tel"
                    inputMode="numeric"
                    value={phone}
                    onChange={handlePhoneChange}
                    placeholder={currentCountry.placeholder}
                    className="w-full px-4 py-3 bg-gray-100 rounded-2xl outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-2">
                  Пароль
                </label>

                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Придумайте пароль"
                  className="w-full px-4 py-4 bg-gray-100 rounded-2xl outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold mb-2">
                  Повторите пароль
                </label>

                <input
                  type="password"
                  value={repeatPassword}
                  onChange={(e) => setRepeatPassword(e.target.value)}
                  placeholder="Повторите пароль"
                  className="w-full px-4 py-4 bg-gray-100 rounded-2xl outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
)}       
            {error && (
              <p className="mt-4 text-sm font-semibold text-red-500">
                {error}
              </p>
            )}

            {registerMessage && (
              <div className="mt-4 text-sm font-semibold text-green-700">
                {registerMessage}
              </div>
            )}

{telegramLink ? (
  <div className="mt-4 space-y-2.5">
    <a
      href={telegramLink}
      target="_blank"
      rel="noopener noreferrer"
      className="w-full py-3.5 bg-[#24A1DE] hover:bg-[#1f8ec4] text-white rounded-2xl font-bold flex items-center justify-center gap-2.5 transition shadow-md"
    >
      <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
        <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/>
      </svg>
      <span>Подтвердить через Telegram</span>
    </a>

    <button
      type="button"
      onClick={() => {
        setTelegramLink("");
        setRegisterMessage("");
        setMode("login");
      }}
      className="w-full py-3 bg-gray-100 hover:bg-gray-200 text-gray-900 rounded-2xl font-bold text-sm transition"
    >
      Я подтвердил номер → Войти
    </button>
  </div>
) : (
<button
  type="submit"
  disabled={loading}
  className="w-full mt-5 py-3.5 bg-black text-white rounded-2xl font-bold text-base hover:bg-gray-800 transition disabled:opacity-50 flex items-center justify-center gap-3"
>
  {loading ? (
    <>
      <svg
        className="w-5 h-5 animate-spin"
        viewBox="0 0 24 24"
        fill="none"
      >
        <circle
          className="opacity-25"
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeWidth="4"
        />
        <path
          className="opacity-75"
          fill="currentColor"
          d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
        />
      </svg>

      <span>Выполняется проверка...</span>
    </>
  ) : (
    "Зарегистрироваться"
  )}
</button>
)}


          </form>
        )}
      </div>
    </div>
  );
}

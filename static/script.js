let isLogin = true;

function toggleMode() {
    isLogin = !isLogin;

    const actionInput = document.getElementById('form-action');
    const submitBtn = document.getElementById('submit-btn');
    const toggleText = document.getElementById('toggle-text');

    actionInput.value = isLogin ? 'login' : 'register';
    submitBtn.innerText = isLogin ? 'Войти' : 'Создать аккаунт';
    toggleText.innerText = isLogin
        ? 'Нет аккаунта? Зарегистрироваться'
        : 'Уже есть аккаунт? Войти';
}
import nova.Session

Session.test('01_Guest') { p ->
    p.go('/checkout')
    p.until { p.driver.currentUrl.contains('/login?returnUrl=') }
    p.fill('#login-email','abc')
    p.click('.p2-login-form button[type=submit]')
    p.el('.p2-field-error')
    assert p.driver.currentUrl.contains('/login')
}

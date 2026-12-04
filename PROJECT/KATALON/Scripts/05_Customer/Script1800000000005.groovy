import nova.Session

Session.test('05_Customer') { p ->
    def key=UUID.randomUUID().toString().take(12)
    def email='qa-'+key+'@example.com'
    p.go('/register')
    p.fill('#reg-fullname','Khách Kiểm Thử')
    p.fill('#reg-phone','0901234567')
    p.fill('#reg-email',email)
    p.fill('#reg-password','NovaTest@2026')
    p.fill('#reg-confirm-password','NovaTest@2026')
    p.click('.p3-checkbox-row input')
    p.click('.p3-register-form button[type=submit]')
    def otp=p.el('.p3-hint-text strong').text
    assert otp ==~ /[0-9]{6}/
    otp.eachWithIndex { digit,i -> p.el('[aria-label="Chữ số xác thực '+(i+1)+'"]').sendKeys(digit.toString()) }
    p.click('.auth-verify-submit')
    p.until { !p.driver.currentUrl.contains('/register') }
    p.go('/account')
    p.until { p.el('.acct-profile-form input[type=email]').getAttribute('value') == email }
    p.go('/category/CPU')
    p.click('.p1-card-add-btn:not([disabled])')
    p.el('.toast')
    p.click('a[aria-label="Giỏ hàng"]')
    p.click('.p7-checkout-cta')
    p.click('input[value=showroom]')
    p.fill('#chk-fullname','Khách Kiểm Thử')
    p.fill('#chk-phone','0901234567')
    p.text('.p7-radio-card','Chuyển khoản VietQR')
    assert !p.el('body').text.toLowerCase().contains('vnpay') && !p.el('body').text.toLowerCase().contains('momo')
    p.click('button.p7-checkout-cta')
    def code=p.el('.p7-success-code strong').text
    p.click('.p7-success-actions a')
    p.text('h1',code)
    p.click('.uc6-btn-cancel')
    p.click('.uc6-modal button[type=submit]')
    p.text('.uc6-status-badge','Đã hủy')
    p.go('/orders')
    p.text('body',code)
    p.go('/support')
    p.click('.uc10c-header button')
    p.fill('.uc10c-field textarea','Katalon '+key)
    p.click('.uc10c-form-actions button[type=submit]')
    p.text('.uc10c-bubble','Katalon '+key)
    p.go('/admin/users')
    p.text('h1','Không có quyền truy cập')
}

import nova.Session
import org.openqa.selenium.WindowType

Session.test(caseId.toString()) { p ->
    def path = { new URI(p.driver.currentUrl).path }
    def sessionValue = { key -> p.driver.executeScript('return sessionStorage.getItem(arguments[0])', key) }
    def submit = '.p2-login-form button[type=submit]'
    def banner = '.p2-error-alert'
    def success = checkType in ['LOGIN', 'NEW_TAB']
    assert success || checkType in ['DENIED', 'EMAIL_ERROR'] : "Kiểu kiểm thử không hợp lệ: ${caseId}"
    p.go('/login')
    p.fill('#login-email', email ?: '')
    p.fill('#login-password', password ?: '')
    p.click(submit)
    p.until { path() != '/login' || p.all(banner) }
    if (p.all(banner).any { it.text.contains('Bạn gửi yêu cầu quá nhanh') }) {
        Thread.sleep(61000)
        p.click(submit)
    }

    if (success) {
        def initialPath = checkType == 'NEW_TAB' ? '/' : expectedPath
        p.until { path() == initialPath && sessionValue('nova-auth-user') == email }
        if (checkType == 'NEW_TAB') {
            p.driver.switchTo().newWindow(WindowType.TAB)
            p.go(expectedPath)
        }
        p.until {
            path() == expectedPath && sessionValue('nova-auth-user') == email &&
                sessionValue('nova-role') == expectedRole && sessionValue('nova-access-token')
        }
        if (checkType == 'NEW_TAB') p.text('h1, h2', 'Lịch sử đơn hàng')
    } else {
        p.text(checkType == 'EMAIL_ERROR' ? '.p2-field-error' : banner, expectedText)
        assert path() == expectedPath && !sessionValue('nova-access-token') && !sessionValue('nova-auth-user') : caseId
    }
}

package nova
import org.openqa.selenium.*
import org.openqa.selenium.chrome.*
import org.openqa.selenium.support.ui.*
import java.time.Duration

class Portal {
    WebDriver driver
    File root
    String base
    static Portal open(File root, String base, boolean headless) {
        assert base == 'http://127.0.0.1:5188' : 'Use the isolated test website'
        def binary = new File(root, '.runtime/chromedriver')
        assert binary.canExecute() : 'Run update-driver.command first'
        def service = new ChromeDriverService.Builder().usingDriverExecutable(binary).usingAnyFreePort().build()
        def options = new ChromeOptions()
        options.addArguments('--window-size=1440,960')
        if (headless) options.addArguments('--headless=new')
        new Portal(driver:new ChromeDriver(service, options), root:root, base:base)
    }
    void go(String path) { driver.get(base + path) }
    def until(Closure check, int seconds=30) {
        new WebDriverWait(driver,Duration.ofSeconds(seconds)).ignoring(StaleElementReferenceException).until { def value = check.call(); value ? value : null }
    }
    def all(String css) { driver.findElements(By.cssSelector(css)).findAll { it.displayed } }
    WebElement el(String css) { until { all(css).find() } as WebElement }
    void click(String css) {
        until {
            def e=all(css).find { it.enabled }
            if (!e) return false
            driver.executeScript("arguments[0].scrollIntoView({block:'center'})",e)
            try { e.click(); return true } catch(ElementClickInterceptedException ignored) { return false }
        }
    }
    void button(String label) {
        def e=until { all('button').find { it.enabled && it.text.contains(label) } }
        driver.executeScript("arguments[0].scrollIntoView({block:'center'})",e)
        e.click()
    }
    void fill(String css,String value) { el(css).sendKeys(Keys.chord(Keys.COMMAND,'a'), Keys.BACK_SPACE, value) }
    void text(String css,String expected) { until { all(css).any { it.text.contains(expected) } } }
    void login(String role) {
        go('/login')
        fill('#login-email',role+'@pcstore.vn')
        fill('#login-password',role.capitalize()+'@2026')
        click('.p2-login-form button[type=submit]')
        until { !driver.currentUrl.contains('/login') || all('[role=alert]').any { it.text.contains('quá nhanh') } }
        if (driver.currentUrl.contains('/login')) {
            // Authentication is limited to five calls per minute on the test API.
            Thread.sleep(61000)
            click('.p2-login-form button[type=submit]')
            until { !driver.currentUrl.contains('/login') }
        }
    }
}

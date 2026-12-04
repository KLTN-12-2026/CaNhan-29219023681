package nova
import com.kms.katalon.core.configuration.RunConfiguration
import com.kms.katalon.core.webui.driver.DriverFactory
import com.kms.katalon.core.webui.keyword.WebUiBuiltInKeywords as WebUI
import internal.GlobalVariable

class Session {
    static void test(String name, Closure scenario) {
        def page = Portal.open(new File(RunConfiguration.getProjectDir()), GlobalVariable.baseUrl, GlobalVariable.headless)
        try {
            DriverFactory.changeWebDriver(page.driver)
            scenario.call(page)
        } catch(Throwable failure) {
            try { WebUI.takeScreenshot(new File(RunConfiguration.getReportFolder(),name+'-failure.png').path) }
            catch(Exception screenshotError) { failure.addSuppressed(screenshotError) }
            throw failure
        } finally { page.driver.quit() }
    }
}

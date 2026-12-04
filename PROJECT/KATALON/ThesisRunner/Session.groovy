package nova
import org.openqa.selenium.OutputType
import java.nio.file.Files

class Session {
    static File root
    static File folder
    static Map evidence
    static void test(String name, Closure scenario) {
        def page = Portal.open(root, 'http://127.0.0.1:5188', true)
        try {
            evidence.browser = page.driver.capabilities.browserVersion
            scenario.call(page)
        } finally {
            try {
                evidence.url = page.driver.currentUrl
                def image = new File(folder, 'final.png')
                Files.write(image.toPath(), page.driver.getScreenshotAs(OutputType.BYTES))
                evidence.screenshot = folder.name + '/final.png'
            } catch (Exception e) {
                evidence.captureError = e.message
            } finally {
                page.driver.quit()
            }
        }
    }
}

import com.google.gson.GsonBuilder
import java.time.OffsetDateTime
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import javax.xml.parsers.DocumentBuilderFactory

def root = new File('.').canonicalFile
def report = new File(args[0])
def loader = new GroovyClassLoader(this.class.classLoader)
loader.parseClass(new File(root, 'Keywords/nova/Portal.groovy'))
def session = loader.parseClass(new File(root, 'ThesisRunner/Session.groovy'))
session.root = root
def json = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create()
def cases = []
def db = DocumentBuilderFactory.newInstance().newDocumentBuilder()
def links = db.parse(new File(root, 'Test Suites/Regression.ts')).getElementsByTagName('testCaseLink')
for (int i = 0; i < links.getLength(); i++) {
    def link = links.item(i)
    if (link.getElementsByTagName('isRun').item(0).getTextContent() == 'true') {
        def testId = link.getElementsByTagName('testCaseId').item(0).getTextContent()
        cases << [script: testId.tokenize('/').last(), variables: [:]]
    }
}
def excelSuite = db.parse(new File(root, 'Test Suites/Excel_Catalog.ts'))
def excelCase = excelSuite.getElementsByTagName('testCaseId').item(0).textContent.tokenize('/').last()
json.fromJson(new File(report,'catalog-input.json').text, List).each { row ->
    cases << [script: excelCase, variables: row]
}
def records = []
cases.eachWithIndex { task, index ->
    def id = task.variables.caseId ?: task.script
    def folder = new File(report, String.format('%02d-',index + 1) + id.replaceAll(/[^a-zA-Z0-9_-]/,'_'))
    folder.mkdir()
    def record = [id: id, script: task.script, variables: task.variables,
                  startedAt: OffsetDateTime.now().toString()]
    long start = System.nanoTime()
    session.folder = folder
    session.evidence = record
    try {
        def source = new File(root, 'Scripts/'+task.script).listFiles().find { it.name.endsWith('.groovy') }
        assert source : 'Thiếu kịch bản ' + task.script
        def test = loader.parseClass(source).newInstance()
        test.binding = new Binding(task.variables)
        test.run()
        record.status = 'PASS'
    } catch (Throwable error) {
        record.status = 'FAIL'
        record.error = error.toString()
        new File(folder,'error.log').withPrintWriter('UTF-8') { error.printStackTrace(it) }
    }
    record.finishedAt = OffsetDateTime.now().toString()
    record.seconds = Math.round((System.nanoTime()-start)/1e7)/100
    records << record
    def temp = new File(report, 'results.tmp')
    temp.setText(json.toJson(records),'UTF-8')
    Files.move(temp.toPath(),new File(report,'results.json').toPath(),StandardCopyOption.REPLACE_EXISTING)
    println "${record.status} ${id} (${record.seconds}s)"
}
System.exit(records.every { it.status == 'PASS' } ? 0 : 1)

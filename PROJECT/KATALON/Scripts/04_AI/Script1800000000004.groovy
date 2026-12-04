import nova.Session

Session.test('04_AI') { p ->
    p.go('/')
    p.click('[aria-label="Mở trợ lý AI tư vấn cấu hình PC"]')
    def input='[aria-label="Nhập câu hỏi tư vấn cấu hình PC"]'
    p.fill(input,'Dựng PC gaming 30 triệu bắt buộc CPU Intel')
    p.click('.uc7-send-btn')
    p.until({ p.all('.uc7-build-card') },90)
    def cpu=p.all('.uc7-part-row').find { it.findElement(org.openqa.selenium.By.cssSelector('.uc7-part-tag')).text == 'CPU' }
    assert cpu != null
    def name=cpu.findElement(org.openqa.selenium.By.cssSelector('.uc7-part-name')).text
    assert name.toLowerCase().contains('intel')
    def price=p.el('.uc7-build-price').text.replaceAll(/[^0-9]/,'').toLong()
    assert price > 0 && price <= 30000000
    p.fill(input,'Vì sao chọn CPU này?')
    p.click('.uc7-send-btn')
    p.until({ def replies=p.all('.uc7-bubble.is-ai'); replies.last().text.contains(name) && replies.last().text.contains('tổng giá') },90)
}

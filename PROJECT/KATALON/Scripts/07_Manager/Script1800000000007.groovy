import nova.Session

Session.test('07_Manager') { p ->
    p.login('manager')
    p.go('/manager/products')
    p.button('Thêm sản phẩm mới')
    new org.openqa.selenium.support.ui.Select(p.el('[role=dialog] select')).selectByVisibleText('CPU')
    p.text('[role=dialog]','Thông số kỹ thuật · CPU')
    p.el('[role=dialog] input[type=file]').sendKeys(new File(p.root,'Fixtures/product.png').absolutePath)
    p.until { p.el('[role=dialog] img[alt="Xem trước ảnh đại diện"]').getAttribute('src').startsWith('blob:') }
    p.go('/manager/ai')
    p.click('.uc12-main-tabs button:nth-child(2)')
    p.el('.uc12-tab2-grid')
    p.go('/manager/reports')
    p.click('.uc13-main-tabs button:nth-child(2)')
    assert p.el('.uc13-main-tabs button:nth-child(2)').getAttribute('aria-selected') == 'true'
}

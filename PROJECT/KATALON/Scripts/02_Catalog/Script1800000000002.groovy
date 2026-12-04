import nova.Session

Session.test('02_Catalog') { p ->
    p.go('/')
    p.fill('input[role=combobox]','Intel')
    p.click('.nc-search-results [role=option]')
    p.until { p.driver.currentUrl.contains('/products/') }
    p.text('h1','Intel')
    p.go('/category/PC%20Gaming?maxPrice=14999999')
    p.el('.p1-price-now')
    assert p.all('.p1-price-now').every { it.text.replaceAll(/[^0-9]/,'').toLong() < 15000000 }
    p.go('/category/CPU')
    p.click('.p5-compare-btn')
    p.click('.p5-compare-btn:not(.is-selected):not([disabled])')
    p.click('.compare-go-btn')
    p.until { p.all('.compare-product-name').size() == 2 }
}

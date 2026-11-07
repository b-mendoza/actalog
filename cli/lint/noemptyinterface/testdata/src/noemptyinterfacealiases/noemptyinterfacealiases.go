package noemptyinterfacealiases

type Dynamic = any // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"

type Dynamic2 interface{} // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"

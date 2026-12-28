window.onload = (event) => {
	var input = document.getElementById('displaycommon');

	if (input === null)
	{
		return;
	}
	
	var highlightedItems = document.querySelectorAll('.commonkeys-checkbox');
	
	if (highlightedItems.length === 0)
	{
		var checkboxedlabel = document.getElementById('checkboxandlabel');
		
		if (checkboxedlabel === null)
		{
			return;
		}
		checkboxedlabel.style.display = 'none';
		return;
	}
	
	highlightedItems.forEach((highlightedItem) => 
	{
		highlightedItem.style.display = input.checked? 'block': 'none';
	});
	
	input.onchange = function() {
		highlightedItems.forEach((highlightedItem) => 
		{
			highlightedItem.style.display = this.checked? 'block': 'none';
		});
	}
};

